import { execFile } from 'node:child_process';
import { watchFile, unwatchFile } from 'node:fs';
import { open, rename, rm, stat } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { dirname, join, resolve } from 'node:path';
import { promisify } from 'node:util';
import { MeetingError } from './asr.js';
import { BYTES_PER_FRAME, SAMPLE_RATE } from './protocol.js';
import { waveHeader } from './wave.js';
const runFile = promisify(execFile);
const maxPcmBytes = 0xffff_ffff - 36;
const pcmSubtype = Buffer.from('0100000000001000800000aa00389b71', 'hex');
function tooLarge() {
    return new MeetingError('dsh-meeting-anywhere/size', '解码后的 WAV 超过 4 GiB，请分段导入。');
}
function invalidAudio() {
    return new MeetingError('dsh-meeting-anywhere/audio', '录音内容不完整，或音频格式无法识别。');
}
async function readAt(file, offset, length) {
    const data = Buffer.allocUnsafe(length);
    let used = 0;
    while (used < length) {
        const { bytesRead } = await file.read(data, used, length - used, offset + used);
        if (!bytesRead)
            throw invalidAudio();
        used += bytesRead;
    }
    return data;
}
// Accept local audio containers by their bytes, including uploads without a filename
// extension. Playlists and text/URL references never reach a system decoder.
function recognizedContainer(header) {
    const tag = header.toString('latin1', 0, 4);
    const form = header.toString('latin1', 8, 12);
    return tag === 'fLaC' || tag === 'OggS' || tag === 'caff' || tag.startsWith('ID3')
        || (tag === 'FORM' && (form === 'AIFF' || form === 'AIFC'))
        || ((tag === 'RF64' || tag === 'BW64') && form === 'WAVE')
        || header.toString('latin1', 4, 8) === 'ftyp' || header.readUInt32BE(0) === 0x1a45dfa3
        || header.readUInt32BE(0) === 0x3026b275 || header.toString('latin1', 0, 5) === '#!AMR'
        || (header[0] === 0xff && (header[1] & 0xe0) === 0xe0);
}
// RIFF metadata can put the PCM payload well beyond byte 44. Inspect the chunks
// before handing other encodings to a platform decoder.
async function pcm16(file, signal) {
    const { size } = await file.stat();
    if (size < 12)
        throw invalidAudio();
    const header = await readAt(file, 0, 12);
    if (header.toString('latin1', 0, 4) !== 'RIFF' || header.toString('latin1', 8) !== 'WAVE') {
        if (!recognizedContainer(header))
            throw invalidAudio();
        return;
    }
    const end = header.readUInt32LE(4) + 8;
    if (end < 12 || end > size)
        throw invalidAudio();
    let format;
    let payload;
    for (let offset = 12; offset + 8 <= end;) {
        signal.throwIfAborted();
        const chunk = await readAt(file, offset, 8);
        const name = chunk.toString('ascii', 0, 4);
        const length = chunk.readUInt32LE(4);
        const content = offset + 8;
        if (content + length > end)
            throw invalidAudio();
        if (name === 'fmt ') {
            if (length < 16 || format)
                throw invalidAudio();
            format = await readAt(file, content, Math.min(length, 40));
        }
        else if (name === 'data') {
            if (payload || !length)
                throw invalidAudio();
            payload = { offset: content, size: length };
        }
        offset = content + length + length % 2;
    }
    if (!format || !payload)
        throw invalidAudio();
    const tag = format.readUInt16LE(0);
    const extensiblePcm = tag === 0xfffe && format.length === 40 && format.readUInt16LE(16) >= 22
        && format.readUInt16LE(18) === 16 && format.subarray(24, 40).equals(pcmSubtype);
    if ((tag !== 1 && !extensiblePcm) || format.readUInt16LE(14) !== 16)
        return;
    const channels = format.readUInt16LE(2);
    const rate = format.readUInt32LE(4);
    const align = channels * BYTES_PER_FRAME;
    if (!channels || !rate || format.readUInt16LE(12) !== align || payload.size % align)
        throw invalidAudio();
    return { ...payload, channels, rate };
}
async function normalizeWave(input, output, signal) {
    const source = await open(input, 'r');
    try {
        const format = await pcm16(source, signal);
        if (!format)
            return;
        const { channels, rate, offset, size } = format;
        const align = channels * BYTES_PER_FRAME;
        const inputFrames = size / align;
        const outputFrames = Math.max(1, Math.round(inputFrames * SAMPLE_RATE / rate));
        if (outputFrames * BYTES_PER_FRAME > maxPcmBytes) {
            throw tooLarge();
        }
        // Very high channel counts or sample rates are better handled by the native decoder.
        if (channels > 32 || rate > 384_000 || rate < 1_000)
            return;
        const target = await open(output, 'wx', 0o600);
        try {
            await target.writeFile(Buffer.from(waveHeader(outputFrames * BYTES_PER_FRAME)));
            const ratio = rate / SAMPLE_RATE;
            const batch = Math.min(SAMPLE_RATE * 2, Math.floor(1024 * 1024 / (align * ratio)));
            for (let n = 0; n < outputFrames; n += batch) {
                signal.throwIfAborted();
                const count = Math.min(batch, outputFrames - n);
                const first = Math.floor(n * rate / SAMPLE_RATE);
                const last = Math.min(inputFrames, Math.ceil((n + count) * rate / SAMPLE_RATE) + (rate < SAMPLE_RATE ? 1 : 0));
                const data = await readAt(source, offset + first * align, (last - first) * align);
                if (rate === SAMPLE_RATE && channels === 1) {
                    await target.writeFile(data);
                    continue;
                }
                const mono = new Float64Array(last - first);
                for (let i = 0; i < mono.length; i++) {
                    let sum = 0;
                    for (let c = 0; c < channels; c++)
                        sum += data.readInt16LE(i * align + c * BYTES_PER_FRAME);
                    mono[i] = sum / channels;
                }
                const pcm = Buffer.allocUnsafe(count * BYTES_PER_FRAME);
                for (let i = 0; i < count; i++) {
                    const left = (n + i) * rate / SAMPLE_RATE - first;
                    const frame = Math.floor(left);
                    let sample;
                    if (rate <= SAMPLE_RATE) {
                        const next = Math.min(frame + 1, mono.length - 1);
                        sample = mono[frame] + (mono[next] - mono[frame]) * (left - frame);
                    }
                    else {
                        // Average over the source interval before decimation. The phase is
                        // anchored to the original file across all streaming batches.
                        const right = Math.min((n + i + 1) * rate / SAMPLE_RATE - first, mono.length);
                        let sum = 0;
                        for (let j = frame; j < right; j++)
                            sum += mono[j] * (Math.min(j + 1, right) - Math.max(j, left));
                        sample = sum / (right - left);
                    }
                    pcm.writeInt16LE(Math.round(sample), i * BYTES_PER_FRAME);
                }
                await target.writeFile(pcm);
            }
        }
        finally {
            await target.close();
        }
        return outputFrames / SAMPLE_RATE;
    }
    finally {
        await source.close();
    }
}
async function decode(input, output, signal) {
    async function run(command, args) {
        const limit = new AbortController();
        const check = (info) => {
            if (info.size > 0xffff_ffff + 8)
                limit.abort(tooLarge());
        };
        watchFile(output, { interval: 500, persistent: false }, check);
        try {
            await runFile(command, args, {
                signal: AbortSignal.any([signal, limit.signal]), windowsHide: true, maxBuffer: 256 * 1024,
            });
            check(await stat(output));
        }
        finally {
            unwatchFile(output, check);
            signal.throwIfAborted();
            limit.signal.throwIfAborted();
        }
    }
    if (process.platform === 'darwin') {
        try {
            await run('/usr/bin/afconvert', ['-f', 'WAVE', '-d', 'LEI16@16000', '-c', '1', '--mix', input, output]);
            return;
        }
        catch (error) {
            if (error instanceof MeetingError)
                throw error;
            signal.throwIfAborted();
        }
    }
    try {
        await run('ffmpeg', [
            '-nostdin', '-hide_banner', '-loglevel', 'error', '-xerror', '-y',
            '-protocol_whitelist', 'file', '-format_whitelist', 'mov,mp3,aac,flac,ogg,matroska,webm,wav,aiff,caf,asf,amr',
            '-i', input, '-map', '0:a:0', '-vn', '-ac', '1', '-ar', String(SAMPLE_RATE), '-c:a', 'pcm_s16le', '-f', 'wav', output,
        ]);
    }
    catch (cause) {
        if (cause instanceof MeetingError)
            throw cause;
        signal.throwIfAborted();
        const missing = cause.code === 'ENOENT';
        if (missing && process.platform !== 'darwin') {
            throw new MeetingError('dsh-meeting-anywhere/audio', '此格式需要本机安装 FFmpeg，也可以上传 16 位 PCM WAV。');
        }
        throw new MeetingError('dsh-meeting-anywhere/audio', '未能解码这段录音，请确认文件可播放，或导出为 16 位 PCM WAV 后重试。');
    }
}
export async function convertImportedAudio(input, output, signal) {
    signal.throwIfAborted();
    const id = randomUUID();
    const dir = dirname(output);
    const decoded = join(dir, id + '.decoded.wav');
    const normalized = join(dir, id + '.normalized.wav');
    try {
        let duration = await normalizeWave(input, normalized, signal);
        if (duration === undefined) {
            await decode(resolve(input), resolve(decoded), signal);
            duration = await normalizeWave(decoded, normalized, signal);
            if (duration === undefined)
                throw invalidAudio();
        }
        signal.throwIfAborted();
        await rename(normalized, output);
        return duration;
    }
    finally {
        await Promise.all([decoded, normalized].map(file => rm(file, { force: true })));
    }
}
