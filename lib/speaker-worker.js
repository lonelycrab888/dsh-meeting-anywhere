import { createRequire } from 'node:module';
import { parentPort, workerData } from 'node:worker_threads';
import { LONG_DIARIZATION_SECONDS, MAX_VOICE_SAMPLE_SECONDS, MIN_VOICE_SAMPLE_SECONDS, SAMPLE_RATE } from './protocol.js';
const { modulePath, segmentation, embedding } = workerData;
const sherpa = createRequire(import.meta.url)(modulePath);
const options = { model: embedding, numThreads: 2, provider: 'cpu' };
const shortThreshold = 0.75;
const longThreshold = 0.85;
let extractor;
let diarizer;
function makeDiarizer() {
    return new sherpa.OfflineSpeakerDiarization({
        segmentation: { pyannote: { model: segmentation }, numThreads: 2, provider: 'cpu' },
        embedding: options,
        clustering: { numClusters: -1, threshold: shortThreshold },
        minDurationOn: 0.35,
        minDurationOff: 0.3,
    });
}
function vector(samples) {
    if (samples.length < SAMPLE_RATE)
        return;
    extractor ??= new sherpa.SpeakerEmbeddingExtractor(options);
    const stream = extractor.createStream();
    stream.acceptWaveform({ sampleRate: SAMPLE_RATE, samples });
    stream.inputFinished();
    if (!extractor.isReady(stream))
        return;
    // Electron disallows external ArrayBuffers, so copy the native result into a JS-owned buffer.
    const values = extractor.compute(stream, false);
    const norm = Math.hypot(...values);
    if (!Number.isFinite(norm) || norm <= 0)
        return;
    return Array.from(values, value => value / norm);
}
function isolatedSpans(span, sorted) {
    const intervals = [];
    let start = span.start;
    for (const other of sorted) {
        if (other.start >= span.end || start >= span.end)
            break;
        if (other.speaker === span.speaker || other.end <= start)
            continue;
        if (other.start > start)
            intervals.push({ start, end: other.start });
        start = Math.max(start, other.end);
    }
    if (start < span.end)
        intervals.push({ start, end: span.end });
    return intervals.filter(interval => interval.end - interval.start >= 0.5);
}
function describe(error) {
    return error instanceof Error ? error.message.split('\n')[0] : String(error);
}
// The aggregate favors the longest turns. Sample independent clean turns across
// the window as well, so a change of pronunciation can be corroborated later.
function representativeVectors(samples, group) {
    if (!group.vector)
        return [];
    const spans = group.sampleSpans.filter(span => span.end - span.start >= 1.5);
    const count = Math.min(4, spans.length);
    const chosen = [];
    for (let i = 0; i < count && chosen.length < 3; i++) {
        const span = spans[Math.round(i * (spans.length - 1) / Math.max(1, count - 1))];
        const length = Math.min(4, span.end - span.start);
        const start = Math.round((span.start + (span.end - span.start - length) / 2) * SAMPLE_RATE);
        const example = vector(samples.subarray(start, start + Math.round(length * SAMPLE_RATE)));
        if (!example)
            continue;
        const similarity = (v) => v.reduce((sum, value, index) => sum + value * example[index], 0);
        const agreement = similarity(group.vector);
        if (agreement < 0.35 || agreement > 0.95 || chosen.some(v => similarity(v) > 0.95))
            continue;
        chosen.push(example);
    }
    return chosen;
}
function describeGroups(samples, segments) {
    const seconds = samples.length / SAMPLE_RATE;
    segments = segments.filter(span => Number.isFinite(span.start) && Number.isFinite(span.end))
        .map(span => ({ ...span, start: Math.max(0, span.start), end: Math.min(seconds, span.end) }))
        .filter(span => span.start < span.end)
        .sort((a, b) => a.start - b.start);
    const groups = new Map();
    for (const segment of segments) {
        const group = groups.get(segment.speaker) ?? { spans: [], sampleSpans: [] };
        group.spans.push(segment);
        group.sampleSpans.push(...isolatedSpans(segment, segments));
        groups.set(segment.speaker, group);
    }
    let embeddingWarning;
    for (const group of groups.values()) {
        const sample = new Float32Array(MAX_VOICE_SAMPLE_SECONDS * SAMPLE_RATE);
        let written = 0;
        for (const span of [...group.sampleSpans].sort((a, b) => (b.end - b.start) - (a.end - a.start))) {
            const start = Math.round(span.start * SAMPLE_RATE);
            const end = Math.min(Math.round(span.end * SAMPLE_RATE), start + sample.length - written);
            if (end <= start)
                continue;
            sample.set(samples.subarray(start, end), written);
            written += end - start;
            if (written === sample.length)
                break;
        }
        try {
            group.vector = vector(sample.subarray(0, written));
            if (written >= MIN_VOICE_SAMPLE_SECONDS * SAMPLE_RATE) {
                const representatives = representativeVectors(samples, group);
                if (representatives.length)
                    group.representatives = representatives;
            }
        }
        catch (error) {
            embeddingWarning ??= `部分发言未能提取声纹（${describe(error)}）。`;
        }
    }
    return { groups: [...groups.values()], embeddingWarning };
}
function distinctVoices(groups) {
    const clean = groups.filter(group => group.vector &&
        group.sampleSpans.reduce((sum, span) => sum + span.end - span.start, 0) >= MIN_VOICE_SAMPLE_SECONDS);
    return clean.some((group, index) => clean.slice(index + 1).some(other => {
        const score = group.vector.reduce((sum, x, i) => sum + x * other.vector[i], 0);
        return score < 0.55;
    }));
}
function analyze(samples, speakerCount) {
    if (!samples.length)
        return { groups: [] };
    const model = diarizer ??= makeDiarizer();
    const run = (threshold) => {
        model.setConfig({ clustering: { numClusters: -1, threshold } });
        let segments = model.process(samples);
        if (speakerCount > 0 && new Set(segments.map(span => span.speaker)).size > speakerCount) {
            model.setConfig({ clustering: { numClusters: speakerCount, threshold } });
            segments = model.process(samples);
        }
        return segments;
    };
    const long = samples.length >= LONG_DIARIZATION_SECONDS * SAMPLE_RATE;
    const segments = run(long ? longThreshold : shortThreshold);
    // On long windows the stronger clustering may combine similar voices. Accept
    // the finer partition only when two distinct voices each have clean speech.
    if (long && speakerCount !== 1 && new Set(segments.map(span => span.speaker)).size === 1 &&
        segments.reduce((sum, span) => sum + span.end - span.start, 0) >= 2 * MIN_VOICE_SAMPLE_SECONDS) {
        const alternative = run(shortThreshold);
        if (new Set(alternative.map(span => span.speaker)).size > 1) {
            const finer = describeGroups(samples, alternative);
            if (distinctVoices(finer.groups))
                return finer;
        }
    }
    return describeGroups(samples, segments);
}
parentPort?.on('message', ({ kind, samples, speakerCount }) => {
    try {
        parentPort?.postMessage({ value: kind === 'embed' ? vector(samples) : analyze(samples, speakerCount) });
    }
    catch (error) {
        const stage = kind === 'embed' ? '提取声纹' : '区分说话人';
        parentPort?.postMessage({ error: `sherpa-onnx ${stage}失败（${describe(error)}）。` });
    }
});
