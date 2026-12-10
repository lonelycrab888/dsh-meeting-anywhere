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
function requestError(connection, status) {
    const official = connection.mode === 'deepseek';
    const service = official ? 'DeepSeek' : '自定义 ASR 服务';
    switch (status) {
        case 400: return official ? 'DeepSeek 无法读取这段录音。' : '自定义 ASR 服务拒绝了转写请求。请检查模型 ID 和音频格式。';
        case 401: return official ? 'DeepSeek API Key 无效。请更新 DSH 模型设置中的密钥。' : '自定义 ASR 身份验证失败，请检查插件设置中的 ASR Key。';
        case 402: return `${service}余额不足。`;
        case 403: return `当前 Key 无法访问${service}的语音识别服务。`;
        case 404: return `${service}未找到转写端点或模型。请检查设置。`;
        case 408:
        case 504: return `${service}转写超时，请重试这一段。`;
        case 413: return `这段录音超出了${service}的大小限制。`;
        case 429: return `${service}转写请求过多，请稍后重试。`;
        case 503: return `${service}繁忙，请稍后重试。`;
        default: return `${service}转写请求失败（HTTP ${status}）。`;
    }
}
export async function transcribe(audio, provider, signal) {
    signal.throwIfAborted();
    const connection = typeof provider === 'string'
        ? { mode: 'deepseek', endpoint: ASR_URL, key: provider } : provider;
    const service = connection.mode === 'deepseek' ? 'DeepSeek' : '自定义 ASR 服务';
    const timeout = AbortSignal.timeout(90_000);
    const form = new FormData();
    form.set('file', new Blob([audio], { type: 'audio/wav' }), 'recording.wav');
    if (connection.mode === 'custom' && connection.model)
        form.set('model', connection.model);
    const response = await fetch(connection.endpoint, {
        method: 'POST',
        headers: connection.key ? { Authorization: `Bearer ${connection.key}` } : {},
        body: form,
        redirect: 'error',
        signal: AbortSignal.any([signal, timeout]),
    }).catch(() => {
        signal.throwIfAborted();
        throw new MeetingError('dsh-meeting-anywhere/network', timeout.aborted
            ? `${service}转写超时，请重试这一段。`
            : `无法连接${service}，请检查转写端点和 DSH 的网络连接。`);
    });
    if (!response.ok) {
        void response.body?.cancel().catch(() => { });
        throw new MeetingError(`dsh-meeting-anywhere/asr-${response.status}`, requestError(connection, response.status));
    }
    const result = await response.json().catch(() => undefined);
    signal.throwIfAborted();
    if (timeout.aborted)
        throw new MeetingError('dsh-meeting-anywhere/timeout', `${service}转写超时，请重试这一段。`);
    if (typeof result !== 'object' || result === null || !('text' in result) || typeof result.text !== 'string') {
        throw new MeetingError('dsh-meeting-anywhere/response', `${service}返回了无法读取的转写结果，需要含 text 字符串的 JSON 对象。`);
    }
    return result.text.trim();
}
