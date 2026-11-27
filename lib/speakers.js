import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import { MeetingError } from './asr.js';
import { BYTES_PER_FRAME } from './protocol.js';
const runFile = promisify(execFile);
const require = createRequire(import.meta.url);
const release = 'https://github.com/k2-fsa/sherpa-onnx/releases/download';
const segmentationAsset = {
    path: 'speaker-segmentation-models/sherpa-onnx-pyannote-segmentation-3-0.tar.bz2',
    hash: '24615ee884c897d9d2ba09bb4d30da6bb1b15e685065962db5b02e76e4996488',
};
const embeddingAsset = {
    path: 'speaker-recongition-models/3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx',
    hash: 'f1ee61be04000b50392a63442e5dd9feaea7e81dddd494d3647cf1c3d88a1498',
};
export function pcmSamples(pcm) {
    const samples = new Float32Array(pcm.length / BYTES_PER_FRAME);
    for (let i = 0; i < samples.length; i++)
        samples[i] = pcm.readInt16LE(i * BYTES_PER_FRAME) / 32768;
    return samples;
}
function sherpaEntry() {
    try {
        const host = require.resolve('@deepseek-ai/dsh-experimental-speech-to-text-sensevoice/package.json');
        return createRequire(host).resolve('sherpa-onnx-node');
    }
    catch (_) {
        throw new MeetingError('dsh-meeting-anywhere/models', '当前 DSH 缺少 sherpa-onnx-node 本地运行库。');
    }
}
async function fetchModel(asset, signal) {
    try {
        const response = await fetch(`${release}/${asset.path}`, {
            signal: AbortSignal.any([signal, AbortSignal.timeout(180_000)]),
        });
        if (!response.ok)
            throw new Error('HTTP download failure');
        const file = Buffer.from(await response.arrayBuffer());
        if (createHash('sha256').update(file).digest('hex') !== asset.hash)
            throw new Error('Model integrity failure');
        return file;
    }
    catch (_) {
        signal.throwIfAborted();
        throw new MeetingError('dsh-meeting-anywhere/models', '本地说话人模型下载或校验失败。请检查 GitHub 连接后重试。');
    }
}
export class SpeakerModels {
    directory;
    lifetime;
    preparing;
    segmentation;
    embedding;
    constructor(directory, lifetime) {
        this.directory = directory;
        this.lifetime = lifetime;
        this.segmentation = join(directory, 'pyannote-segmentation-3.0.onnx');
        this.embedding = join(directory, 'speaker-eres2net.onnx');
    }
    async ready() {
        return Promise.all([access(this.segmentation), access(this.embedding)]).then(() => true, () => false);
    }
    async prepare() {
        this.lifetime.throwIfAborted();
        if (this.preparing)
            return this.preparing;
        if (await this.ready())
            return;
        this.preparing ??= this.install().finally(() => { this.preparing = undefined; });
        return this.preparing;
    }
    async install() {
        sherpaEntry();
        await mkdir(this.directory, { recursive: true, mode: 0o700 });
        const stage = join(this.directory, randomUUID());
        await mkdir(stage, { mode: 0o700 });
        const tar = join(stage, 'segmentation.tar.bz2');
        const embedFile = join(stage, 'embedding.onnx');
        const segmentationFile = join(stage, 'segmentation.onnx');
        try {
            await writeFile(tar, await fetchModel(segmentationAsset, this.lifetime), { mode: 0o600 });
            await writeFile(embedFile, await fetchModel(embeddingAsset, this.lifetime), { mode: 0o600 });
            const { stdout } = await runFile('tar', ['-xOf', tar, 'sherpa-onnx-pyannote-segmentation-3-0/model.onnx'], {
                encoding: 'buffer', maxBuffer: 12 * 1024 * 1024, signal: this.lifetime,
            });
            await writeFile(segmentationFile, stdout, { mode: 0o600 });
            await rename(segmentationFile, this.segmentation);
            await rename(embedFile, this.embedding);
        }
        finally {
            await Promise.all([tar, embedFile, segmentationFile].map(file => unlink(file).catch(() => { })));
            await rmdir(stage).catch(() => { });
        }
    }
    async using(task) {
        await this.prepare();
        this.lifetime.throwIfAborted();
        const worker = new SpeakerWorker({
            modulePath: sherpaEntry(), segmentation: this.segmentation, embedding: this.embedding,
        }, this.lifetime);
        try {
            return await task(worker);
        }
        finally {
            await worker.dispose();
        }
    }
}
class SpeakerWorker {
    signal;
    worker;
    failure;
    reject;
    abort;
    constructor(workerData, signal) {
        this.signal = signal;
        this.worker = new Worker(new URL('./speaker-worker.js', import.meta.url), { workerData });
        this.abort = () => { void this.dispose(); };
        signal.addEventListener('abort', this.abort, { once: true });
        this.worker.on('error', error => this.fail(`无法启动 sherpa-onnx 说话人进程（${error.message.split('\n')[0]}）。`));
        this.worker.on('exit', () => this.fail());
    }
    fail(message = 'sherpa-onnx 说话人进程已中断。') {
        this.failure ??= new MeetingError('dsh-meeting-anywhere/models', message);
        this.reject?.(this.failure);
        this.reject = undefined;
    }
    request(kind, samples, speakerCount = 0) {
        this.signal.throwIfAborted();
        if (this.failure)
            return Promise.reject(this.failure);
        return new Promise((resolve, reject) => {
            this.reject = reject;
            this.worker.once('message', (result) => {
                this.reject = undefined;
                if (result.error)
                    reject(new MeetingError('dsh-meeting-anywhere/models', result.error));
                else
                    resolve(result.value);
            });
            this.worker.postMessage({ kind, samples, speakerCount }, [samples.buffer]);
        });
    }
    embed(samples) { return this.request('embed', samples); }
    analyze(samples, speakerCount) {
        return this.request('analyze', samples, speakerCount);
    }
    async dispose() {
        this.signal.removeEventListener('abort', this.abort);
        if (this.failure)
            return;
        this.fail();
        await this.worker.terminate();
    }
}
function similarity(a, b) {
    return a.length === b.length ? a.reduce((total, value, index) => total + value * b[index], 0) : -1;
}
export class MeetingSpeakers {
    profiles;
    unknown = [];
    seen = new Map();
    constructor(profiles) {
        this.profiles = profiles;
    }
    assign(groups, seconds) {
        const used = new Set();
        const spans = [];
        const sampleTurns = [];
        for (const group of [...groups].sort((a, b) => a.spans[0].start - b.spans[0].start)) {
            const candidate = group.vector;
            let selected;
            if (candidate) {
                const [best, next] = this.profiles.map(profile => ({ profile, score: similarity(candidate, profile.vector) }))
                    .sort((a, b) => b.score - a.score);
                if (best && best.score >= 0.70 && !used.has(best.profile.id) && (!next || best.score - next.score >= 0.05)) {
                    selected = { id: best.profile.id, label: best.profile.name };
                }
                if (!selected) {
                    let score = 0.65;
                    for (const previous of this.unknown) {
                        if (!previous.vector || used.has(previous.id))
                            continue;
                        const match = similarity(candidate, previous.vector);
                        if (match >= score) {
                            selected = previous;
                            score = match;
                        }
                    }
                }
            }
            if (!selected) {
                const next = this.unknown.length + 1;
                selected = { id: `speaker-${next}`, label: `说话人 ${next}` };
                this.unknown.push({ ...selected, vector: candidate });
            }
            this.seen.set(selected.id, { id: selected.id, label: selected.label });
            used.add(selected.id);
            for (const span of group.spans) {
                spans.push({ start: span.start, end: span.end, speaker: selected.id });
            }
            for (const span of group.sampleSpans)
                sampleTurns.push({ ...span, speaker: selected.id });
        }
        const turns = [];
        let end = 0;
        for (const span of spans.sort((a, b) => a.start - b.start)) {
            const start = Math.max(end, span.start);
            if (span.end - start < 0.25)
                continue;
            const previous = turns.at(-1);
            if (previous?.speaker === span.speaker && start - previous.end <= 0.75)
                previous.end = span.end;
            else
                turns.push({ ...span, start });
            end = span.end;
        }
        if (turns.length === 0) {
            this.seen.set('unknown', { id: 'unknown', label: '说话人未识别' });
            turns.push({ start: 0, end: seconds, speaker: 'unknown' });
        }
        return { turns, sampleTurns };
    }
    labels() { return [...this.seen.values()]; }
}
