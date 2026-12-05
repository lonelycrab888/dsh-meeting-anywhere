import { execFile } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import { access, mkdir, rename, rmdir, unlink, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { Worker } from 'node:worker_threads';
import { MeetingError } from './asr.js';
import { BYTES_PER_FRAME, MAX_VOICE_SAMPLE_SECONDS, MIN_VOICE_SAMPLE_SECONDS } from './protocol.js';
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
const unassigned = { id: 'unassigned', label: '待确认说话人' };
const undetected = { id: 'unknown', label: '说话人未识别' };
const meetingMatch = 0.65;
const profileMatch = 0.70;
const sameWindowMatch = 0.75;
const representativeMatch = 0.82;
const maxRepresentatives = 6;
const margin = 0.05;
function rank(items, score) {
    return items.map(item => ({ item, score: score(item) })).sort((a, b) => b.score - a.score);
}
function confident(ranked, threshold, separation = margin) {
    const [first, second] = ranked;
    return first && first.score >= threshold && (!second || first.score - second.score >= separation) ? first : undefined;
}
function addRepresentatives(voice, observation) {
    if (observation.cleanSeconds < MIN_VOICE_SAMPLE_SECONDS || !observation.group.representatives?.length)
        return;
    const samples = [...voice.representatives];
    for (const sample of observation.group.representatives) {
        if (sample.length !== voice.center.length || samples.some(old => similarity(old, sample) > 0.90))
            continue;
        samples.push(sample);
    }
    voice.representatives = samples.slice(-maxRepresentatives);
}
function updateCenter(voice, observation) {
    const weight = Math.min(MAX_VOICE_SAMPLE_SECONDS, observation.cleanSeconds);
    if (weight < MIN_VOICE_SAMPLE_SECONDS)
        return;
    const combined = voice.center.map((value, i) => value * voice.weight + observation.vector[i] * weight);
    const norm = Math.hypot(...combined);
    if (norm > 0 && Number.isFinite(norm)) {
        voice.center = combined.map(value => value / norm);
        voice.weight = Math.min(voice.weight + weight, 5 * MAX_VOICE_SAMPLE_SECONDS);
        addRepresentatives(voice, observation);
    }
}
export class MeetingSpeakers {
    profiles;
    speakerCount;
    voices = [];
    seen = new Map();
    nextAnonymous = 1;
    constructor(profiles, speakerCount = 0) {
        this.profiles = profiles;
        this.speakerCount = speakerCount;
    }
    admit(observation, profile) {
        if (this.speakerCount > 0 && this.voices.length >= this.speakerCount)
            return;
        const number = this.nextAnonymous;
        if (!profile)
            this.nextAnonymous++;
        const voice = {
            id: profile?.id ?? `speaker-${number}`, label: profile?.name ?? `说话人 ${number}`,
            profileId: profile?.id, center: observation.vector, representatives: [],
            weight: Math.min(MAX_VOICE_SAMPLE_SECONDS, observation.cleanSeconds),
        };
        addRepresentatives(voice, observation);
        this.voices.push(voice);
        return voice;
    }
    assign(groups, seconds, singleWindow = false) {
        const assigned = new Map();
        const localGroups = new Map();
        // Keep pre-window evidence stable while confident assignments update the running centers.
        const history = this.voices.map(voice => ({ voice, center: voice.center, representatives: voice.representatives }));
        const observations = [];
        for (const group of groups) {
            if (!group.vector?.length || !group.spans.length)
                continue;
            const cleanSeconds = group.sampleSpans.reduce((sum, span) => sum + span.end - span.start, 0);
            if (cleanSeconds >= 1)
                observations.push({ group, vector: group.vector, cleanSeconds });
        }
        const bind = (observation, voice, localThreshold = sameWindowMatch) => {
            const previous = localGroups.get(voice) ?? [];
            // Native clustering can split a single voice into two local groups. Only join
            // groups with corroborating embeddings and no simultaneous speech.
            for (const group of previous) {
                if (!group.vector || similarity(observation.vector, group.vector) < localThreshold)
                    return false;
                if (observation.group.spans.some(a => group.spans.some(b => a.start < b.end && b.start < a.end)))
                    return false;
            }
            localGroups.set(voice, [...previous, observation.group]);
            assigned.set(observation.group, voice);
            return true;
        };
        // Give the strongest evidence for each enrolled name first choice within this window.
        const named = observations.flatMap(observation => {
            const match = confident(rank(this.profiles, profile => similarity(observation.vector, profile.vector)), profileMatch);
            return match ? [{ observation, ...match }] : [];
        }).sort((a, b) => b.score - a.score);
        const namedGroups = new Set(named.map(match => match.observation.group));
        for (const { observation, item: profile } of named) {
            let voice = this.voices.find(item => item.profileId === profile.id);
            if (!voice) {
                const anonymous = this.voices.filter(item => !item.profileId && !localGroups.has(item));
                voice = confident(rank(anonymous, item => similarity(observation.vector, item.center)), meetingMatch)?.item;
                if (voice) {
                    // Keep the original id so earlier turns also get the newly recognized name.
                    voice.profileId = profile.id;
                    voice.label = profile.name;
                }
                else {
                    voice = this.admit(observation, profile);
                }
            }
            if (voice && bind(observation, voice) && voice.center !== observation.vector)
                updateCenter(voice, observation);
        }
        // Compare every remaining group before updating any centers. An early, weaker
        // utterance must not take an identity away from a stronger match later in the window.
        const unnamed = observations.filter(item => !namedGroups.has(item.group));
        const matches = unnamed.flatMap(observation => {
            const ranked = rank(this.voices, voice => similarity(observation.vector, voice.center));
            const match = confident(ranked, ranked[0]?.item.profileId ? profileMatch : meetingMatch);
            return match ? [{ observation, ...match }] : [];
        }).sort((a, b) => b.score - a.score);
        for (const { observation, item: voice } of matches) {
            if (bind(observation, voice))
                updateCenter(voice, observation);
        }
        const pending = unnamed.filter(item => !assigned.has(item.group));
        if (this.speakerCount > 0 && this.voices.length + pending.length > this.speakerCount) {
            pending.sort((a, b) => b.cleanSeconds - a.cleanSeconds);
        }
        else if (!singleWindow) {
            // Establish reliable voices before assigning brief replies from the same window.
            pending.sort((a, b) => Number(a.cleanSeconds < MIN_VOICE_SAMPLE_SECONDS) - Number(b.cleanSeconds < MIN_VOICE_SAMPLE_SECONDS));
        }
        for (const observation of pending) {
            const ranked = rank(this.voices, voice => similarity(observation.vector, voice.center));
            const local = confident(ranked, sameWindowMatch);
            if (local && localGroups.has(local.item) && bind(observation, local.item)) {
                updateCenter(local.item, observation);
                continue;
            }
            if (!singleWindow && observation.cleanSeconds < MIN_VOICE_SAMPLE_SECONDS)
                continue;
            const priorCenters = rank(history, previous => similarity(observation.vector, previous.center));
            const prior = confident(priorCenters, meetingMatch - margin, 2 * margin);
            if (prior && observation.cleanSeconds >= MIN_VOICE_SAMPLE_SECONDS) {
                // A person's long, pooled embedding can soften a distinct way of speaking.
                // Require both the prior center and an individual clean utterance to select
                // the same person over alternative voices. Never train their center on this recovery.
                const samples = rank(history, previous => Math.max(-1, ...previous.representatives.map(sample => similarity(observation.vector, sample))));
                const ref = confident(samples, representativeMatch, 2 * margin);
                const voice = prior.item.voice;
                const local = localGroups.get(voice) ?? [];
                const confirmed = local.some(group => group.vector &&
                    similarity(group.vector, prior.item.center) >= sameWindowMatch && (!voice.profileId || namedGroups.has(group)));
                if (ref?.item === prior.item && (confirmed || (!voice.profileId && !local.length))
                    && bind(observation, voice, 0.50))
                    continue;
            }
            // A borderline match before or after this window's updates cannot establish a new person.
            if ((ranked[0]?.score ?? -1) >= meetingMatch - margin || (priorCenters[0]?.score ?? -1) >= meetingMatch - margin)
                continue;
            const voice = this.admit(observation);
            if (voice)
                bind(observation, voice);
        }
        const spans = [];
        const sampleTurns = [];
        for (const group of groups) {
            const speaker = assigned.get(group) ?? unassigned;
            for (const span of group.spans)
                spans.push({ start: span.start, end: span.end, speaker: speaker.id });
            if (speaker.id !== unassigned.id) {
                for (const span of group.sampleSpans)
                    sampleTurns.push({ start: span.start, end: span.end, speaker: speaker.id });
            }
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
            turns.push({ start: 0, end: seconds, speaker: undetected.id });
        }
        const present = new Set(turns.map(turn => turn.speaker));
        for (const voice of [...assigned.values(), unassigned, undetected]) {
            if (present.has(voice.id))
                this.seen.set(voice.id, voice);
        }
        return { turns, sampleTurns };
    }
    labels() { return [...this.seen.values()].map(({ id, label }) => ({ id, label })); }
}
