import { randomUUID } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { lstat, mkdir, open, readFile, readdir, realpath, rename, rm, unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { MeetingError, transcribe } from './asr.js';
import { archiveFolder, archivedRecordings, optionalJson, readArchivedRecording, RECORDING_ID } from './archive-files.js';
import { BYTES_PER_FRAME, MAX_RECORDING_TITLE, MAX_VOICE_SAMPLE_SECONDS, MIN_VOICE_SAMPLE_SECONDS, SAMPLE_RATE, SEGMENT_SECONDS, WAV_HEADER_BYTES, } from './protocol.js';
import { MeetingSpeakers, SpeakerModels, pcmSamples } from './speakers.js';
import { transcriptText } from './transcript.js';
import { waveHeader, waveParts } from './wave.js';
const CHUNK = /^(\d{8})\.wav$/;
const AUDIO_FILE = /^recording(?:-\d+)?\.wav$/;
const BYTES_PER_SECOND = SAMPLE_RATE * BYTES_PER_FRAME;
const WINDOW_FRAMES = SAMPLE_RATE * 90;
const VOICE_SAMPLE_FRAMES = SAMPLE_RATE * MAX_VOICE_SAMPLE_SECONDS;
const RIFF_PCM_LIMIT = 0xffff_ffff - 36;
export function recordingDate(date, timeZone) {
    const formatter = new Intl.DateTimeFormat('en-CA', {
        timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
        hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    const parts = Object.fromEntries(formatter.formatToParts(date).map(part => [part.type, part.value]));
    return {
        day: `${parts.year}-${parts.month}-${parts.day}`,
        time: `${parts.hour}${parts.minute}${parts.second}`,
        timeZone: formatter.resolvedOptions().timeZone,
    };
}
async function replaceFile(path, contents) {
    const temp = `${path}.${randomUUID()}.tmp`;
    try {
        await writeFile(temp, contents, { mode: 0o600 });
        await rename(temp, path);
    }
    finally {
        await unlink(temp).catch(() => { });
    }
}
function writeJson(path, value) {
    return replaceFile(path, JSON.stringify(value, null, 2) + '\n');
}
function errorText(error) {
    return error instanceof MeetingError ? error.message : '处理录音时发生错误。请确认工作区文件可读写后重试。';
}
function validLabel(value) {
    if (typeof value !== 'string' || !value.trim() || value.trim().length > 60 || /[\r\n]/.test(value)) {
        throw new MeetingError('dsh-meeting-anywhere/input', '姓名应为 1 至 60 个字符。');
    }
    return value.trim();
}
function disposition(record, name) {
    const attachment = `attachment; filename="${record.id}-${name}"`;
    const title = record.title?.replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/gu, '-').replace(/[. ]+$/u, '');
    if (!title)
        return attachment;
    const suffix = name === 'report.md' ? ' - 会议总结.md' : name === 'transcript.txt' ? '.txt' : name.slice('recording'.length);
    const filename = Buffer.from(`${title}${suffix}`).toString('utf8');
    const encoded = encodeURIComponent(filename).replace(/['()*]/gu, char => `%${char.charCodeAt(0).toString(16).toUpperCase()}`);
    return `${attachment}; filename*=UTF-8''${encoded}`;
}
function chunkName(index) { return `${String(index).padStart(8, '0')}.wav`; }
async function segments(folder) {
    const dir = join(folder, 'segments');
    const names = (await readdir(dir, { withFileTypes: true }))
        .filter(entry => entry.isFile() && CHUNK.test(entry.name)).map(entry => entry.name).sort();
    const files = [];
    for (const [index, name] of names.entries()) {
        if (name !== chunkName(index))
            throw new MeetingError('dsh-meeting-anywhere/audio', '录音片段不连续，原文件已保留。');
        const file = join(dir, name);
        const { size } = await lstat(file);
        if (size <= WAV_HEADER_BYTES || size > WAV_HEADER_BYTES + SEGMENT_SECONDS * BYTES_PER_SECOND
            || (size - WAV_HEADER_BYTES) % BYTES_PER_FRAME !== 0) {
            throw new MeetingError('dsh-meeting-anywhere/audio', '录音片段损坏，原文件已保留。');
        }
        files.push({ file, bytes: size - WAV_HEADER_BYTES });
    }
    return files;
}
async function merge(folder, chunks) {
    const parts = waveParts(chunks, RIFF_PCM_LIMIT + WAV_HEADER_BYTES);
    const names = [];
    for (const [index, range] of parts.entries()) {
        const part = chunks.slice(range.start, range.end);
        const name = parts.length === 1 ? 'recording.wav' : `recording-${index + 1}.wav`;
        const target = join(folder, name);
        const stage = `${target}.${randomUUID()}.tmp`;
        try {
            const out = await open(stage, 'wx', 0o600);
            try {
                await out.writeFile(Buffer.from(waveHeader(part.reduce((total, chunk) => total + chunk.bytes, 0))));
                for (const chunk of part)
                    await out.writeFile((await readFile(chunk.file)).subarray(WAV_HEADER_BYTES));
            }
            finally {
                await out.close();
            }
            await rename(stage, target);
            names.push(name);
        }
        finally {
            await unlink(stage).catch(() => { });
        }
    }
    return names;
}
async function pcmRange(file, frame, frames) {
    const pcm = Buffer.alloc(frames * BYTES_PER_FRAME);
    const handle = await open(file, 'r');
    try {
        let offset = 0;
        while (offset < pcm.length) {
            const { bytesRead } = await handle.read(pcm, offset, pcm.length - offset, WAV_HEADER_BYTES + frame * BYTES_PER_FRAME + offset);
            if (!bytesRead)
                throw new MeetingError('dsh-meeting-anywhere/audio', '合并录音的内容不完整。');
            offset += bytesRead;
        }
        return pcm;
    }
    finally {
        await handle.close();
    }
}
function appendTurns(target, spans, part, start, offset) {
    for (const span of spans) {
        const first = Math.round(span.start * SAMPLE_RATE);
        const last = Math.round(span.end * SAMPLE_RATE);
        if (last <= first)
            continue;
        target.push({
            part, frame: start + first, frames: last - first, speaker: span.speaker,
            start: (offset + start + first) / SAMPLE_RATE, end: (offset + start + last) / SAMPLE_RATE,
        });
    }
}
function speakerAudio(plan, id) {
    if (id === 'unknown')
        return { samples: [], clip: undefined, canRemember: false };
    const samples = (plan.sampleTurns ?? plan.turns)
        .filter(turn => turn.speaker === id).sort((a, b) => b.frames - a.frames);
    const clip = samples[0] ?? plan.turns.filter(turn => turn.speaker === id).sort((a, b) => b.frames - a.frames)[0];
    const canRemember = samples.reduce((sum, turn) => sum + turn.frames, 0) >= SAMPLE_RATE * MIN_VOICE_SAMPLE_SECONDS;
    return { samples, clip, canRemember };
}
function readTurn(record, folder, turn, frames) {
    const file = record.audio[turn.part];
    if (!file || !AUDIO_FILE.test(file))
        throw new MeetingError('dsh-meeting-anywhere/audio', '找不到说话人对应的录音。');
    return pcmRange(join(folder, file), turn.frame, frames);
}
export class MeetingLibrary {
    workspace;
    signal;
    apiKey;
    root;
    configFile;
    pendingRemoval;
    models;
    requests = new Map();
    processing = new Set();
    reporting = new Set();
    previews = new Map();
    active = new Set();
    constructor(workspace, signal, apiKey) {
        this.workspace = workspace;
        this.signal = signal;
        this.apiKey = apiKey;
        this.root = join(workspace, 'Recordings');
        // Retain the existing settings, voiceprints, and models when the package is renamed.
        const configDir = join(workspace, '.dsh-meeting');
        this.configFile = join(configDir, 'settings.json');
        this.pendingRemoval = join(configDir, 'removed-recordings');
        this.models = new SpeakerModels(join(configDir, 'models'), signal);
    }
    async initialize() {
        await mkdir(this.root, { recursive: true, mode: 0o700 });
        await mkdir(join(this.workspace, '.dsh-meeting'), { mode: 0o700, recursive: true });
        if (await realpath(this.pendingRemoval).catch(() => undefined) === this.pendingRemoval) {
            for (const entry of await readdir(this.pendingRemoval, { withFileTypes: true })) {
                if (entry.isDirectory() && RECORDING_ID.test(entry.name)) {
                    await rm(join(this.pendingRemoval, entry.name), { recursive: true, force: true, maxRetries: 2 }).catch(() => { });
                }
            }
        }
    }
    run(key, fn) {
        const next = (this.requests.get(key) ?? Promise.resolve()).catch(() => { }).then(fn);
        this.requests.set(key, next);
        const release = () => { if (this.requests.get(key) === next)
            this.requests.delete(key); };
        void next.then(release, release);
        return next;
    }
    async location(id) {
        if (!RECORDING_ID.test(id))
            throw new MeetingError('dsh-meeting-anywhere/input', '录音编号无效。');
        const directory = await archiveFolder(this.root, id);
        if (directory)
            return directory;
        throw new MeetingError('dsh-meeting-anywhere/missing', '找不到这次录音。');
    }
    async read(folder) {
        const record = await readArchivedRecording(folder);
        if (!record)
            throw new MeetingError('dsh-meeting-anywhere/missing', '找不到录音记录。');
        return record;
    }
    save(folder, record) {
        return writeJson(join(folder, 'meeting.json'), record);
    }
    async settings() {
        return { live: false, speakerOnly: false, speakerCount: 0, profiles: [], ...await optionalJson(this.configFile) };
    }
    async setPreferences(patch) {
        await this.run('settings', async () => writeJson(this.configFile, { ...await this.settings(), ...patch }));
    }
    async profile(name, audio) {
        const label = validLabel(name);
        const seconds = (audio.length - WAV_HEADER_BYTES) / BYTES_PER_SECOND;
        if (seconds < MIN_VOICE_SAMPLE_SECONDS || seconds > 30)
            throw new MeetingError('dsh-meeting-anywhere/audio', '声纹样本须为 3–30 秒的单人讲话。');
        const samples = pcmSamples(audio.subarray(WAV_HEADER_BYTES));
        const energy = samples.reduce((sum, sample) => sum + sample * sample, 0) / samples.length;
        if (energy < 0.000001)
            throw new MeetingError('dsh-meeting-anywhere/audio', '声纹样本音量过低，请重新录制。');
        const vector = await this.models.using(worker => worker.embed(samples));
        if (!vector)
            throw new MeetingError('dsh-meeting-anywhere/audio', '无法提取声纹，请提供清晰的单人讲话。');
        await this.saveProfile(label, vector);
    }
    async saveProfile(label, vector) {
        await this.run('settings', async () => {
            const settings = await this.settings();
            const old = settings.profiles.find(profile => profile.name === label);
            settings.profiles = settings.profiles.filter(profile => profile !== old);
            settings.profiles.push({ id: old?.id ?? randomUUID(), name: label, updatedAt: new Date().toISOString(), vector });
            await writeJson(this.configFile, settings);
        });
    }
    async removeProfile(id) {
        await this.run('settings', async () => {
            const settings = await this.settings();
            settings.profiles = settings.profiles.filter(profile => profile.id !== id);
            await writeJson(this.configFile, settings);
        });
    }
    async begin(sessionId, timeZone) {
        const now = new Date();
        let local;
        try {
            local = recordingDate(now, timeZone);
        }
        catch (_) {
            throw new MeetingError('dsh-meeting-anywhere/input', '录音时区无效。');
        }
        const id = `${local.day}_${local.time}_${randomUUID()}`;
        const folder = join(this.root, local.day, id);
        await mkdir(join(folder, 'segments'), { recursive: true, mode: 0o700 });
        const { live, speakerOnly, speakerCount } = await this.settings();
        const record = {
            id, sessionId, day: local.day, timeZone: local.timeZone, startedAt: now.toISOString(),
            live: live && !speakerOnly, speakerOnly, speakerCount, status: 'recording', seconds: 0,
            audio: [], speakers: [], transcript: [], preview: [],
        };
        await this.save(folder, record);
        this.active.add(id);
        return record;
    }
    async append(id, index, audio) {
        if (!Number.isInteger(index) || index < 0 || index > 99999999
            || audio.length > WAV_HEADER_BYTES + SEGMENT_SECONDS * BYTES_PER_SECOND) {
            throw new MeetingError('dsh-meeting-anywhere/audio', '录音片段编号或长度无效。');
        }
        const folder = await this.location(id);
        await this.run(id, async () => {
            const record = await this.read(folder);
            const chunks = await segments(folder);
            if (index < chunks.length && (await readFile(chunks[index].file)).equals(audio))
                return;
            if (record.status !== 'recording' || index !== chunks.length || !this.active.has(id)) {
                throw new MeetingError('dsh-meeting-anywhere/input', '录音已结束，或收到的片段顺序有误。');
            }
            await replaceFile(join(folder, 'segments', chunkName(index)), audio);
            const start = chunks.reduce((total, chunk) => total + chunk.bytes / BYTES_PER_SECOND, 0);
            record.seconds = start + (audio.length - WAV_HEADER_BYTES) / BYTES_PER_SECOND;
            await this.save(folder, record);
            if (record.live)
                this.enqueuePreview(folder, id, index, start);
        });
    }
    enqueuePreview(folder, id, index, start) {
        const next = (this.previews.get(id) ?? Promise.resolve()).catch(() => { }).then(async () => {
            if (!this.active.has(id) || this.signal.aborted)
                return;
            let result;
            try {
                const audio = await readFile(join(folder, 'segments', chunkName(index)));
                result = { index, start, text: await transcribe(audio, await this.apiKey(), this.signal) };
            }
            catch (error) {
                result = { index, start, error: errorText(error) };
            }
            if (this.signal.aborted)
                return;
            await this.run(id, async () => {
                const record = await this.read(folder);
                if (record.status !== 'recording')
                    return;
                record.preview.push(result);
                await this.save(folder, record);
            });
        });
        this.previews.set(id, next);
        const release = () => { if (this.previews.get(id) === next)
            this.previews.delete(id); };
        void next.then(release, release);
    }
    async finish(id, speakerOnly = false) {
        const folder = await this.location(id);
        await this.run(id, async () => {
            if (this.processing.has(id))
                return;
            const record = await this.read(folder);
            if (record.status === 'ready')
                return;
            if (this.reporting.has(id))
                throw new MeetingError('dsh-meeting-anywhere/input', '总结报告生成结束后可重试录音处理。');
            this.active.delete(id);
            if (speakerOnly)
                record.speakerOnly = true;
            record.endedAt ??= new Date().toISOString();
            record.status = 'processing';
            record.progress = '正在合并录音';
            delete record.error;
            await this.save(folder, record);
            this.processing.add(id);
            void this.process(folder, record).finally(() => this.processing.delete(id)).catch(() => { });
        });
    }
    async makePlan(folder, recording, profiles) {
        return await this.models.using(async (worker) => {
            const identity = new MeetingSpeakers(profiles);
            const turns = [];
            const sampleTurns = [];
            let embeddingWarning;
            let offset = 0;
            for (const [part, name] of recording.audio.entries()) {
                const file = join(folder, name);
                const totalFrames = ((await lstat(file)).size - WAV_HEADER_BYTES) / BYTES_PER_FRAME;
                for (let start = 0; start < totalFrames; start += WINDOW_FRAMES) {
                    this.signal.throwIfAborted();
                    const frames = Math.min(WINDOW_FRAMES, totalFrames - start);
                    const result = await worker.analyze(pcmSamples(await pcmRange(file, start, frames)), recording.speakerCount ?? 0);
                    embeddingWarning ??= result.embeddingWarning;
                    const assigned = identity.assign(result.groups, frames / SAMPLE_RATE);
                    appendTurns(turns, assigned.turns, part, start, offset);
                    appendTurns(sampleTurns, assigned.sampleTurns, part, start, offset);
                }
                offset += totalFrames;
            }
            return { turns, sampleTurns, speakers: identity.labels(), embeddingWarning };
        });
    }
    async process(folder, record) {
        try {
            this.signal.throwIfAborted();
            const inputs = await segments(folder);
            if (!inputs.length)
                throw new MeetingError('dsh-meeting-anywhere/audio', '这次录音没有收到音频片段。');
            record.seconds = inputs.reduce((total, chunk) => total + chunk.bytes / BYTES_PER_SECOND, 0);
            if (!record.audio.length || record.audio.some(name => !AUDIO_FILE.test(name)))
                record.audio = await merge(folder, inputs);
            record.progress = '正在本地区分说话人';
            await this.save(folder, record);
            const planPath = join(folder, 'speaker-plan.json');
            let plan = await optionalJson(planPath);
            const existing = plan ? new Map(record.speakers.map(speaker => [speaker.id, speaker])) : new Map();
            if (!plan) {
                plan = await this.makePlan(folder, record, (await this.settings()).profiles);
                await writeJson(planPath, plan);
            }
            record.speakers = plan.speakers.filter(speaker => !record.speakerOnly || speaker.id !== 'unknown')
                .map(speaker => existing.get(speaker.id) ?? speaker);
            record.speakerWarning = plan.embeddingWarning;
            if (record.speakerOnly) {
                record.status = 'ready';
                return;
            }
            const cache = join(folder, 'transcribed');
            await mkdir(cache, { recursive: true, mode: 0o700 });
            const lines = [];
            const failures = [];
            const key = await this.apiKey();
            for (const [index, turn] of plan.turns.entries()) {
                this.signal.throwIfAborted();
                if (index % 5 === 0) {
                    record.progress = `正在转写 ${index + 1}/${plan.turns.length}`;
                    await this.save(folder, record);
                }
                const saved = join(cache, `${index}.json`);
                let text = await optionalJson(saved);
                if (text === undefined) {
                    try {
                        const pcm = await readTurn(record, folder, turn, turn.frames);
                        const wav = Buffer.concat([Buffer.from(waveHeader(pcm.length)), pcm]);
                        text = await transcribe(wav, key, this.signal);
                        await writeJson(saved, text);
                    }
                    catch (error) {
                        this.signal.throwIfAborted();
                        failures.push(errorText(error));
                        if (error instanceof MeetingError && /\/asr-(401|402|403)$/.test(error.code))
                            throw error;
                        continue;
                    }
                }
                if (text)
                    lines.push({ start: turn.start, end: turn.end, speaker: turn.speaker, text });
            }
            record.transcript = lines;
            await replaceFile(join(folder, 'transcript.txt'), transcriptText(record));
            if (failures.length)
                throw new MeetingError('dsh-meeting-anywhere/partial', `${failures.length} 段转写失败。 ${failures[0]}`);
            record.status = 'ready';
        }
        catch (error) {
            record.status = 'error';
            record.error = this.signal.aborted ? '处理已中断，可以从录音档案重试。' : errorText(error);
        }
        finally {
            delete record.progress;
            await this.save(folder, record);
        }
    }
    archivedStatus(record) {
        const { id } = record;
        if (record.report?.status === 'generating' && !this.reporting.has(id)) {
            record = { ...record, report: { ...record.report, status: 'error', error: '总结报告生成已中断，可以重试。' } };
        }
        if (record.status === 'processing' && !this.processing.has(id)) {
            return { ...record, status: 'error', error: '处理已中断，可以重试。', progress: undefined };
        }
        if (record.status === 'recording' && !this.active.has(id)) {
            return { ...record, status: 'error', error: '录音已中断，可以处理已保存的片段。' };
        }
        return record;
    }
    async detail(id) {
        const folder = await this.location(id);
        const record = this.archivedStatus(await this.read(folder));
        if (!record.speakers.length || record.status === 'processing')
            return record;
        const plan = await optionalJson(join(folder, 'speaker-plan.json'));
        if (!plan)
            return record;
        if (record.speakerOnly || !record.transcript.length) {
            const labels = new Set(record.speakers.map(speaker => speaker.id));
            record.speakerTurns = plan.turns.filter(turn => labels.has(turn.speaker))
                .map(({ start, end, speaker }) => ({ start, end, speaker }));
        }
        record.speakers = record.speakers.map(speaker => {
            const { clip, canRemember } = speakerAudio(plan, speaker.id);
            const sample = clip && { start: clip.start, end: Math.min(clip.end, clip.start + MAX_VOICE_SAMPLE_SECONDS) };
            return { ...speaker, sample, canRemember };
        });
        return record;
    }
    async list() {
        const records = [];
        for await (const record of archivedRecordings(this.root, this.signal)) {
            const { transcript, report, preview: _preview, speakers: _speakers, ...summary } = this.archivedStatus(record);
            records.push({
                ...summary,
                hasTranscript: !!transcript?.some(line => line.text.trim()),
                report: report && { status: report.status, generatedAt: report.generatedAt, error: report.error, available: !!report.markdown },
            });
        }
        return records.sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    }
    async requestReport(id, replace, generate) {
        await this.run(id, async () => {
            this.signal.throwIfAborted();
            if (this.reporting.has(id))
                return;
            const folder = await this.location(id);
            const record = this.archivedStatus(await this.read(folder));
            if (record.id !== id)
                throw new MeetingError('dsh-meeting-anywhere/missing', '找不到录音记录。');
            if (this.active.has(id) || this.processing.has(id)) {
                throw new MeetingError('dsh-meeting-anywhere/input', '录音处理结束后可生成报告。');
            }
            if (!replace && record.report?.markdown)
                return;
            if (!record.transcript.some(line => line.text.trim())) {
                throw new MeetingError('dsh-meeting-anywhere/input', '这条录音还没有可用于总结的转写。');
            }
            record.report = { ...record.report, status: 'generating', error: undefined, sessionId: undefined };
            this.reporting.add(id);
            try {
                await this.save(folder, record);
            }
            catch (error) {
                this.reporting.delete(id);
                throw error;
            }
            void this.createReport(folder, record, generate).finally(() => this.reporting.delete(id)).catch(() => { });
        });
    }
    async createReport(folder, source, generate) {
        let sessionId;
        let result;
        try {
            const markdown = (await generate(source, this.signal, async (id) => {
                sessionId = id;
                await this.run(source.id, async () => {
                    const record = await this.read(folder);
                    record.report = { ...record.report, status: 'generating', sessionId: id };
                    await this.save(folder, record);
                });
            })).trim();
            this.signal.throwIfAborted();
            if (!markdown)
                throw new MeetingError('dsh-meeting-anywhere/report', '模型未返回总结报告，可以重试。');
            result = { status: 'ready', markdown: markdown + '\n', generatedAt: new Date().toISOString() };
        }
        catch (error) {
            const message = this.signal.aborted ? '总结报告生成已中断，可以重试。'
                : error instanceof MeetingError ? error.message : '总结报告生成失败，可以重试。';
            result = { ...source.report, status: 'error', error: message };
        }
        await this.run(source.id, async () => {
            const current = await this.read(folder);
            current.report = { ...result, sessionId };
            await this.save(folder, current);
        });
    }
    async renameRecording(id, title) {
        if (typeof title !== 'string' || title.trim().length > MAX_RECORDING_TITLE || /[\u0000-\u001f\u007f]/u.test(title)) {
            throw new MeetingError('dsh-meeting-anywhere/input', `录音名称最多 ${MAX_RECORDING_TITLE} 个字符，须为单行文本。`);
        }
        await this.run(id, async () => {
            if (this.processing.has(id))
                throw new MeetingError('dsh-meeting-anywhere/input', '录音处理完成后可修改名称。');
            const folder = await this.location(id);
            const record = await this.read(folder);
            record.title = title.trim() || undefined;
            await this.save(folder, record);
        });
    }
    async clearRecordings(ids) {
        if (!Array.isArray(ids) || !ids.length || ids.some(id => typeof id !== 'string' || !RECORDING_ID.test(id))) {
            throw new MeetingError('dsh-meeting-anywhere/input', '请选择要清空的录音。');
        }
        this.signal.throwIfAborted();
        await mkdir(this.pendingRemoval, { recursive: true, mode: 0o700 });
        if (await realpath(this.pendingRemoval) !== this.pendingRemoval) {
            throw new MeetingError('dsh-meeting-anywhere/input', '录音清理目录无效。');
        }
        const result = { removed: 0, busy: 0, failed: 0, pending: 0 };
        for (const id of new Set(ids)) {
            await this.run(id, async () => {
                if (this.active.has(id) || this.processing.has(id) || this.reporting.has(id)) {
                    result.busy++;
                    return;
                }
                const folder = await archiveFolder(this.root, id);
                if (!folder)
                    return;
                // Once moved, a partially completed filesystem deletion can no longer appear in the archive.
                const target = join(this.pendingRemoval, id);
                await rename(folder, target);
                result.removed++;
                await rm(target, { recursive: true, force: true, maxRetries: 2 }).catch(() => { result.pending++; });
            }).catch(() => { result.failed++; });
        }
        return result;
    }
    async renameSpeaker(id, speakerId, label, remember = false) {
        const name = validLabel(label);
        const folder = await this.location(id);
        await this.run(id, async () => {
            const record = await this.read(folder);
            if (!['ready', 'error'].includes(this.archivedStatus(record).status)) {
                throw new MeetingError('dsh-meeting-anywhere/input', '待录音处理完成后可编辑说话人姓名。');
            }
            const speaker = record.speakers.find(item => item.id === speakerId);
            if (!speaker)
                throw new MeetingError('dsh-meeting-anywhere/missing', '找不到这个说话人。');
            if (remember) {
                const plan = await optionalJson(join(folder, 'speaker-plan.json'));
                const audio = plan && speakerAudio(plan, speakerId);
                if (!audio?.canRemember) {
                    throw new MeetingError('dsh-meeting-anywhere/audio', '可用的单人发言不足 3 秒。可以先保存这次录音的姓名。');
                }
                const pcm = Buffer.alloc(VOICE_SAMPLE_FRAMES * BYTES_PER_FRAME);
                let used = 0;
                for (const turn of audio.samples) {
                    const frames = Math.min(turn.frames, VOICE_SAMPLE_FRAMES - used);
                    const part = await readTurn(record, folder, turn, frames);
                    part.copy(pcm, used * BYTES_PER_FRAME);
                    used += frames;
                    if (used >= VOICE_SAMPLE_FRAMES)
                        break;
                }
                const vector = await this.models.using(worker => worker.embed(pcmSamples(pcm.subarray(0, used * BYTES_PER_FRAME))));
                if (!vector)
                    throw new MeetingError('dsh-meeting-anywhere/audio', '无法从发言中提取声纹。可以先保存这次录音的姓名。');
                await this.saveProfile(name, vector);
            }
            speaker.label = name;
            if (record.transcript.length > 0 || (record.status === 'ready' && !record.speakerOnly)) {
                await replaceFile(join(folder, 'transcript.txt'), transcriptText(record));
            }
            await this.save(folder, record);
        });
    }
    async speakerSample(id, speakerId) {
        const folder = await this.location(id);
        const record = await this.read(folder);
        const plan = await optionalJson(join(folder, 'speaker-plan.json'));
        const clip = plan && speakerAudio(plan, speakerId).clip;
        if (!clip || !record.speakers.some(speaker => speaker.id === speakerId)) {
            throw new MeetingError('dsh-meeting-anywhere/missing', '没有可试听的说话人片段。');
        }
        const pcm = await readTurn(record, folder, clip, Math.min(clip.frames, VOICE_SAMPLE_FRAMES));
        const wav = Buffer.concat([Buffer.from(waveHeader(pcm.length)), pcm]);
        return new Response(wav, { headers: { 'Content-Type': 'audio/wav', 'Cache-Control': 'no-store' } });
    }
    async download(id, name) {
        const folder = await this.location(id);
        const record = await this.read(folder);
        if (name === 'report.md') {
            if (!record.report?.markdown)
                throw new MeetingError('dsh-meeting-anywhere/missing', '总结报告还未生成。');
            return new Response(record.report.markdown, {
                headers: {
                    'Content-Type': 'text/markdown; charset=utf-8',
                    'Content-Disposition': disposition(record, name),
                    'Cache-Control': 'no-store',
                },
            });
        }
        if (!(name === 'transcript.txt' || (AUDIO_FILE.test(name) && record.audio.includes(name)))) {
            throw new MeetingError('dsh-meeting-anywhere/input', '下载文件无效。');
        }
        const path = join(folder, name);
        const info = await lstat(path).catch(() => undefined);
        if (!info?.isFile())
            throw new MeetingError('dsh-meeting-anywhere/missing', '文件还未生成。');
        return new Response(Readable.toWeb(createReadStream(path)), {
            headers: {
                'Content-Type': name.endsWith('.wav') ? 'audio/wav' : 'text/plain; charset=utf-8',
                'Content-Length': String(info.size),
                'Content-Disposition': disposition(record, name),
                'Cache-Control': 'no-store',
            },
        });
    }
}
