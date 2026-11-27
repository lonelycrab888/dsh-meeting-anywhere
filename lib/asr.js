import { validateWave } from '@deepseek-ai/dsh-experimental-speech-to-text/wave';
import { ASR_LIMIT_SECONDS, BYTES_PER_FRAME, SAMPLE_RATE, WAV_HEADER_BYTES } from './protocol.js';
export const ASR_URL = 'https://api.deepseek.com/v1/tools/asr';
const MAX_WAV_BYTES = WAV_HEADER_BYTES + ASR_LIMIT_SECONDS * SAMPLE_RATE * BYTES_PER_FRAME;
export class MeetingError extends Error {
    code;
    constructor(code, message) {
        super(message);
        this.code = code;
    }
}
export async function readAudio(request, signal) {
    if (request.headers.get('content-type') !== 'audio/wav' || !request.body) {
        throw new MeetingError('dsh-meeting-anywhere/audio', '录音须为 16 kHz 单声道 PCM WAV。');
    }
    const tooLarge = () => new MeetingError('dsh-meeting-anywhere/size', '单段录音最长 120 秒。');
    if (Number(request.headers.get('content-length')) > MAX_WAV_BYTES)
        throw tooLarge();
    signal.throwIfAborted();
    const reader = request.body.getReader();
    const cancel = () => { void reader.cancel().catch(() => { }); };
    signal.addEventListener('abort', cancel, { once: true });
    const chunks = [];
    let bytes = 0;
    try {
        for (;;) {
            const { done, value } = await reader.read();
            signal.throwIfAborted();
            if (done)
                break;
            bytes += value.byteLength;
            if (bytes > MAX_WAV_BYTES) {
                cancel();
                throw tooLarge();
            }
            chunks.push(value);
        }
    }
    finally {
        signal.removeEventListener('abort', cancel);
        reader.releaseLock();
    }
    const audio = Buffer.concat(chunks, bytes);
    try {
        validateWave(audio, ASR_LIMIT_SECONDS);
    }
    catch (_) {
        throw new MeetingError('dsh-meeting-anywhere/audio', '录音数据不完整，或音频格式不受支持。');
    }
    return audio;
}
const requestErrors = {
    400: 'DeepSeek 无法读取这段录音。',
    401: 'DeepSeek API Key 无效。请更新 DSH 模型设置中的密钥。',
    402: 'DeepSeek API 余额不足。',
    403: '当前 DeepSeek API Key 无法访问语音识别服务。',
    408: '上传录音超时。',
    413: '这段录音超出了 DeepSeek 的大小限制。',
    429: 'DeepSeek 语音识别请求过多，请稍后重试。',
    503: 'DeepSeek 语音识别服务繁忙，请稍后重试。',
    504: 'DeepSeek 语音识别超时，请重试这一段。',
};
export async function transcribe(audio, key, signal) {
    signal.throwIfAborted();
    const timeout = AbortSignal.timeout(90_000);
    const form = new FormData();
    form.set('file', new Blob([audio], { type: 'audio/wav' }), 'recording.wav');
    const response = await fetch(ASR_URL, {
        method: 'POST',
        headers: { Authorization: `Bearer ${key}` },
        body: form,
        redirect: 'error',
        signal: AbortSignal.any([signal, timeout]),
    }).catch(() => {
        signal.throwIfAborted();
        throw new MeetingError('dsh-meeting-anywhere/network', timeout.aborted
            ? 'DeepSeek 语音识别超时，请重试这一段。'
            : '无法连接 DeepSeek 语音识别服务，请检查 DSH 的网络连接。');
    });
    if (!response.ok) {
        void response.body?.cancel().catch(() => { });
        throw new MeetingError(`dsh-meeting-anywhere/asr-${response.status}`, requestErrors[response.status] ?? `DeepSeek 语音识别请求失败（HTTP ${response.status}）。`);
    }
    const result = await response.json().catch(() => undefined);
    signal.throwIfAborted();
    if (timeout.aborted)
        throw new MeetingError('dsh-meeting-anywhere/timeout', 'DeepSeek 语音识别超时，请重试这一段。');
    if (typeof result !== 'object' || result === null || !('text' in result) || typeof result.text !== 'string') {
        throw new MeetingError('dsh-meeting-anywhere/response', 'DeepSeek 返回了无法读取的转写结果。');
    }
    return result.text.trim();
}
