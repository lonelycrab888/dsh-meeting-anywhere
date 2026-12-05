import { lstat, open } from 'node:fs/promises';
import { join } from 'node:path';
import { MeetingError } from './asr.js';
import { BYTES_PER_FRAME, LONG_DIARIZATION_SECONDS, SAMPLE_RATE, WAV_HEADER_BYTES } from './protocol.js';
import { MeetingSpeakers, pcmSamples } from './speakers.js';
export const WINDOW_FRAMES = 300 * SAMPLE_RATE;
export const CONTEXT_FRAMES = 5 * SAMPLE_RATE;
async function readInto(file, frame, pcm) {
    const handle = await open(file, 'r');
    try {
        let offset = 0;
        while (offset < pcm.length) {
            const position = WAV_HEADER_BYTES + frame * BYTES_PER_FRAME + offset;
            const { bytesRead } = await handle.read(pcm, offset, pcm.length - offset, position);
            if (!bytesRead)
                throw new MeetingError('dsh-meeting-anywhere/audio', '合并录音的内容不完整。');
            offset += bytesRead;
        }
    }
    finally {
        await handle.close();
    }
}
export async function pcmRange(file, frame, frames) {
    const pcm = Buffer.alloc(frames * BYTES_PER_FRAME);
    await readInto(file, frame, pcm);
    return pcm;
}
async function recordingParts(folder, names) {
    const parts = [];
    let start = 0;
    for (const name of names) {
        const file = join(folder, name);
        const stat = await lstat(file);
        const frames = (stat.size - WAV_HEADER_BYTES) / BYTES_PER_FRAME;
        if (!stat.isFile() || !Number.isSafeInteger(frames) || frames < 1) {
            throw new MeetingError('dsh-meeting-anywhere/audio', '合并录音的内容不完整。');
        }
        parts.push({ file, start, end: start + frames });
        start += frames;
    }
    if (!parts.length)
        throw new MeetingError('dsh-meeting-anywhere/audio', '找不到合并后的录音。');
    return parts;
}
function speakerWindows(parts, live) {
    const windows = [];
    if (live) {
        const total = parts[parts.length - 1].end;
        for (let start = 0; start < total;) {
            let end = Math.min(start + WINDOW_FRAMES, total);
            // A full window with its right context may already have published speaker IDs.
            // Preserve its boundaries and borrow extra left context for a short remaining tail.
            if (total - end < CONTEXT_FRAMES)
                end = total;
            // Give the recognizer its long-meeting context even if only a few seconds
            // remain. Assignment below trims out all borrowed speech from earlier windows.
            const leftContext = Math.max(CONTEXT_FRAMES, LONG_DIARIZATION_SECONDS * SAMPLE_RATE - (end - start));
            windows.push({ start, end, from: Math.max(0, start - leftContext), to: Math.min(total, end + CONTEXT_FRAMES) });
            start = end;
        }
    }
    else {
        // Keep the balanced 0.2.0 archive boundaries, including at RIFF file breaks.
        for (const part of parts) {
            const length = part.end - part.start;
            const count = Math.ceil(length / WINDOW_FRAMES);
            for (let index = 0; index < count; index++) {
                const start = part.start + Math.floor(index * length / count);
                const end = part.start + Math.floor((index + 1) * length / count);
                windows.push({ start, end, from: Math.max(part.start, start - CONTEXT_FRAMES), to: Math.min(part.end, end + CONTEXT_FRAMES) });
            }
        }
    }
    return windows;
}
async function windowPcm(parts, { from, to }) {
    const pcm = Buffer.alloc((to - from) * BYTES_PER_FRAME);
    for (const part of parts) {
        const first = Math.max(part.start, from);
        const last = Math.min(part.end, to);
        if (last > first) {
            await readInto(part.file, first - part.start, pcm.subarray((first - from) * BYTES_PER_FRAME, (last - from) * BYTES_PER_FRAME));
        }
    }
    return pcm;
}
function appendTurns(target, spans, parts, start, joinBoundary = false) {
    const boundary = joinBoundary ? target.at(-1) : undefined;
    for (const span of spans) {
        const spanStart = start + Math.round(span.start * SAMPLE_RATE);
        const spanEnd = start + Math.round(span.end * SAMPLE_RATE);
        for (const [partIndex, part] of parts.entries()) {
            const first = Math.max(part.start, spanStart);
            const last = Math.min(part.end, spanEnd);
            if (last <= first)
                continue;
            const frame = first - part.start;
            if (boundary && target.at(-1) === boundary && boundary.part === partIndex && boundary.speaker === span.speaker
                && frame - (boundary.frame + boundary.frames) <= 0.75 * SAMPLE_RATE) {
                boundary.frames = last - part.start - boundary.frame;
                boundary.end = last / SAMPLE_RATE;
            }
            else {
                target.push({ part: partIndex, frame, frames: last - first, speaker: span.speaker, start: first / SAMPLE_RATE, end: last / SAMPLE_RATE });
            }
        }
    }
}
function cropSpans(spans, start, end) {
    return spans.filter(span => span.end > start && span.start < end)
        .map(span => ({ start: Math.max(span.start, start) - start, end: Math.min(span.end, end) - start }));
}
export function assignSpeakerWindow(identity, window, result, singleWindow = false) {
    const left = (window.start - window.from) / SAMPLE_RATE;
    const right = (window.end - window.from) / SAMPLE_RATE;
    const groups = result.groups.map(group => ({
        ...group, spans: cropSpans(group.spans, left, right), sampleSpans: cropSpans(group.sampleSpans, left, right),
    })).filter(group => group.spans.length > 0);
    return identity.assign(groups, (window.end - window.start) / SAMPLE_RATE, singleWindow);
}
export async function makeSpeakerPlan(folder, recording, profiles, models, signal, cached) {
    signal.throwIfAborted();
    const parts = await recordingParts(folder, recording.audio);
    const windows = speakerWindows(parts, recording.speakerWindowLayout === 'fixed');
    const speakerCount = recording.speakerCount ?? 0;
    const identity = new MeetingSpeakers(profiles, speakerCount);
    const turns = [];
    const sampleTurns = [];
    let embeddingWarning;
    function assign(window, result) {
        signal.throwIfAborted();
        embeddingWarning ??= result.embeddingWarning;
        const assigned = assignSpeakerWindow(identity, window, result, windows.length === 1);
        appendTurns(turns, assigned.turns, parts, window.start, true);
        appendTurns(sampleTurns, assigned.sampleTurns, parts, window.start);
    }
    if (!cached && windows.length > 1) {
        // Each worker owns its native models; only this ordered consumer assigns meeting IDs.
        await models.using(first => models.using(async (second) => {
            const workers = [first, second];
            for (let i = 0; i < windows.length; i += workers.length) {
                signal.throwIfAborted();
                const batch = windows.slice(i, i + workers.length);
                const results = await Promise.allSettled(batch.map(async (window, lane) => {
                    const pcm = await windowPcm(parts, window);
                    return workers[lane].analyze(pcmSamples(pcm), speakerCount);
                }));
                for (const [j, result] of results.entries()) {
                    if (result.status === 'rejected')
                        throw result.reason;
                    assign(batch[j], result.value);
                }
            }
        }));
    }
    else {
        // Open a native worker on the first miss. Replay of a fully cached meeting works offline.
        for (const [index, window] of windows.entries()) {
            signal.throwIfAborted();
            const pcm = await windowPcm(parts, window);
            const hit = await cached?.(window, pcm);
            if (hit) {
                assign(window, hit);
                continue;
            }
            await models.using(async (worker) => {
                assign(window, await worker.analyze(pcmSamples(pcm), speakerCount));
                for (let i = index + 1; i < windows.length; i++) {
                    signal.throwIfAborted();
                    const next = windows[i];
                    const bytes = await windowPcm(parts, next);
                    const existing = await cached?.(next, bytes);
                    assign(next, existing ?? await worker.analyze(pcmSamples(bytes), speakerCount));
                }
            });
            break;
        }
    }
    return { version: 2, turns, sampleTurns, speakers: identity.labels(), embeddingWarning };
}
