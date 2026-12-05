import { createHash, randomUUID } from 'node:crypto';
import { lstat, mkdir, readFile, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { BYTES_PER_FRAME, SAMPLE_RATE, WAV_HEADER_BYTES } from './protocol.js';
import { pcmSamples } from './speakers.js';
import { CONTEXT_FRAMES, WINDOW_FRAMES } from './window-plan.js';
const cacheDir = '.speaker-windows-v1';
const retryDelay = 60_000;
const idleTimeout = 6 * 60_000;
function cacheFile(folder, range) {
    return join(folder, cacheDir, range.start + '.json');
}
// The same signature must be reproducible from the final merged WAV. A changed
// chunk, window boundary, count hint or damaged result therefore misses the cache.
function signature(count, range, pcm, result) {
    return createHash('sha256').update(JSON.stringify([2, count, range.start, range.end, range.from, range.to]))
        .update(pcm).update(JSON.stringify(result)).digest('hex');
}
async function readCacheFile(folder, file) {
    if (!(await lstat(join(folder, cacheDir))).isDirectory() || !(await lstat(file)).isFile())
        return;
    return JSON.parse(await readFile(file, 'utf8'));
}
export async function readLiveAnalysis(folder, count, range, pcm) {
    try {
        const entry = await readCacheFile(folder, cacheFile(folder, range));
        if (Array.isArray(entry?.analysis?.groups) && entry.signature === signature(count, range, pcm, entry.analysis)) {
            return entry.analysis;
        }
    }
    catch { /* Missing or invalid cached output can always be reconstructed from the WAV. */ }
}
async function writeCacheFile(folder, target, contents) {
    const dir = join(folder, cacheDir);
    await mkdir(dir, { recursive: true, mode: 0o700 });
    if (!(await lstat(dir)).isDirectory())
        throw new Error('说话人缓存目录无效。');
    const temp = target + '.' + randomUUID() + '.tmp';
    try {
        await writeFile(temp, contents, { flag: 'wx', mode: 0o600 });
        await rename(temp, target);
    }
    finally {
        await unlink(temp).catch(() => { });
    }
}
function saveAnalysis(folder, count, range, pcm, analysis) {
    const entry = { signature: signature(count, range, pcm, analysis), analysis };
    return writeCacheFile(folder, cacheFile(folder, range), JSON.stringify(entry));
}
export function saveLiveProfiles(folder, profiles) {
    const checksum = createHash('sha256').update(JSON.stringify(profiles)).digest('hex');
    return writeCacheFile(folder, join(folder, cacheDir, 'profiles.json'), JSON.stringify({ profiles, checksum }));
}
export async function readLiveProfiles(folder) {
    const dir = join(folder, cacheDir);
    const file = join(dir, 'profiles.json');
    try {
        const entry = await readCacheFile(folder, file);
        if (!entry)
            return;
        const { profiles, checksum } = entry;
        if (!Array.isArray(profiles) || !profiles.every(profile => profile && typeof profile.id === 'string' && typeof profile.name === 'string'
            && typeof profile.updatedAt === 'string' && Array.isArray(profile.vector)
            && profile.vector.length > 0 && profile.vector.every(Number.isFinite)))
            return;
        if (checksum === createHash('sha256').update(JSON.stringify(profiles)).digest('hex'))
            return profiles;
    }
    catch { /* Older and partially written recordings can use the workspace profiles. */ }
}
export async function clearLiveAnalysis(folder) {
    const dir = join(folder, cacheDir);
    try {
        if ((await lstat(dir)).isDirectory())
            await rm(dir, { recursive: true, force: true });
    }
    catch { /* The published plan no longer needs these temporary files. */ }
}
async function readSegments(parts, range) {
    const pcm = Buffer.allocUnsafe((range.to - range.from) * BYTES_PER_FRAME);
    let offset = 0;
    let written = 0;
    for (const part of parts) {
        if (offset >= range.to)
            break;
        const end = offset + part.bytes / BYTES_PER_FRAME;
        if (end > range.from) {
            const file = await readFile(part.file);
            if (file.length !== WAV_HEADER_BYTES + part.bytes)
                throw new Error('录音片段长度已改变。');
            const from = Math.max(range.from - offset, 0) * BYTES_PER_FRAME;
            const to = (Math.min(end, range.to) - offset) * BYTES_PER_FRAME;
            written += file.copy(pcm, written, WAV_HEADER_BYTES + from, WAV_HEADER_BYTES + to);
        }
        offset = end;
    }
    if (written !== pcm.length)
        throw new Error('尚未收到完整的说话人分析窗口。');
    return pcm;
}
export class LiveSpeakerAnalysis {
    models;
    signal;
    onWindow;
    captures = new Map();
    constructor(models, signal, onWindow) {
        this.models = models;
        this.signal = signal;
        this.onWindow = onWindow;
        signal.addEventListener('abort', () => {
            for (const capture of this.captures.values()) {
                capture.closed = true;
                capture.wake?.();
            }
            this.captures.clear();
        }, { once: true });
    }
    status(folder) {
        const capture = this.captures.get(folder);
        return { state: capture?.phase ?? 'collecting', analyzedSeconds: (capture?.nextFrame ?? 0) / SAMPLE_RATE };
    }
    enqueue(folder, parts, speakerCount) {
        if (this.signal.aborted)
            return;
        let capture = this.captures.get(folder);
        if (!capture) {
            capture = { folder, parts, speakerCount, totalFrames: 0, nextFrame: 0, closed: false, phase: 'collecting', retryAfter: 0 };
            this.captures.set(folder, capture);
        }
        capture.parts = parts;
        capture.totalFrames = parts.reduce((sum, part) => sum + part.bytes / BYTES_PER_FRAME, 0);
        if (capture.task) {
            capture.wake?.();
        }
        else if (capture.totalFrames >= capture.nextFrame + WINDOW_FRAMES + CONTEXT_FRAMES && Date.now() >= capture.retryAfter) {
            const current = capture;
            current.task = this.run(current).catch(() => {
                current.phase = 'deferred';
                current.retryAfter = Date.now() + retryDelay;
            }).finally(() => { current.task = undefined; });
        }
    }
    async finish(folder) {
        const capture = this.captures.get(folder);
        if (!capture)
            return;
        capture.closed = true;
        capture.wake?.();
        await capture.task;
        this.captures.delete(folder);
    }
    async completed(capture, range, analysis) {
        capture.nextFrame = range.end;
        if (this.onWindow && !capture.closed && !this.signal.aborted) {
            try {
                await this.onWindow(capture.folder, range, analysis);
            }
            catch { /* Preview is optional. */ }
        }
    }
    async nextWindow(capture) {
        while (!capture.closed && !this.signal.aborted) {
            const start = capture.nextFrame;
            const end = start + WINDOW_FRAMES;
            const range = { start, end, from: Math.max(0, start - CONTEXT_FRAMES), to: end + CONTEXT_FRAMES };
            if (range.to > capture.totalFrames) {
                capture.phase = 'waiting';
                // Reuse the model for the next window, and release it if the recorder
                // disappears without a finish request.
                const received = await new Promise(resolve => {
                    const timer = setTimeout(() => resolve(false), idleTimeout);
                    timer.unref();
                    capture.wake = () => { clearTimeout(timer); resolve(true); };
                });
                capture.wake = undefined;
                if (!received)
                    return;
                continue;
            }
            capture.phase = 'analyzing';
            const pcm = await readSegments(capture.parts, range);
            const cached = await readLiveAnalysis(capture.folder, capture.speakerCount, range, pcm);
            if (!cached)
                return { range, pcm };
            await this.completed(capture, range, cached);
        }
    }
    async run(capture) {
        let input = await this.nextWindow(capture);
        if (!input || capture.closed)
            return;
        await this.models.using(async (worker) => {
            while (input && !capture.closed && !this.signal.aborted) {
                const result = await worker.analyze(pcmSamples(input.pcm), capture.speakerCount);
                this.signal.throwIfAborted();
                await saveAnalysis(capture.folder, capture.speakerCount, input.range, input.pcm, result);
                await this.completed(capture, input.range, result);
                input = undefined; // Release the audio while waiting for the next capture interval.
                input = await this.nextWindow(capture);
            }
        });
    }
}
