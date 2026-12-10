import { credentialKey } from '@deepseek-ai/dsh-credentials';
import { ASR_URL, MeetingError } from './asr.js';
const storeKey = credentialKey('dsh-meeting-anywhere', 'asr');
function endpointAddress(value) {
    if (!value)
        return '';
    let url;
    try {
        url = new URL(value);
    }
    catch {
        throw new MeetingError('dsh-meeting-anywhere/input', '请输入完整的 ASR 端点 URL（含 http:// 或 https://）。');
    }
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) {
        throw new MeetingError('dsh-meeting-anywhere/input', 'ASR 端点须为 HTTP(S) 地址，且不能包含账号、密码或片段标识。');
    }
    for (const field of url.searchParams.keys()) {
        if (/^(?:api[-_]?key|access[-_]?token|token|key|authorization|signature|sig)$/i.test(field)) {
            throw new MeetingError('dsh-meeting-anywhere/input', '请将认证信息填入 ASR Key 栏，端点 URL 会显示在设置中。');
        }
    }
    return url.href;
}
function credentialsError() {
    return new MeetingError('dsh-meeting-anywhere/credential', '无法访问 DSH 的会议 ASR 凭据。请检查 DSH 凭据存储。');
}
function unpack(record) {
    if (record && record.kind !== 'api-key')
        throw credentialsError();
    const env = record?.env;
    const mode = env?.DSH_MEETING_ASR_MODE ?? 'deepseek';
    if (mode !== 'deepseek' && mode !== 'custom')
        throw credentialsError();
    return {
        mode, endpoint: env?.DSH_MEETING_ASR_ENDPOINT ?? '', model: env?.DSH_MEETING_ASR_MODEL ?? '', key: record?.key,
    };
}
async function read(ctx) {
    try {
        return unpack(await ctx.credentials.readRecord(storeKey));
    }
    catch {
        throw credentialsError();
    }
}
export async function getAsrSettings(ctx) {
    const { mode, endpoint, model, key } = await read(ctx);
    return { mode, endpoint, model, hasKey: !!key };
}
export async function setAsrSettings(ctx, input) {
    if (!input || typeof input !== 'object' || Array.isArray(input)) {
        throw new MeetingError('dsh-meeting-anywhere/input', 'ASR 设置无效。');
    }
    const { mode, endpoint, model, key } = input;
    if ((mode !== 'deepseek' && mode !== 'custom') || typeof endpoint !== 'string' || endpoint.length > 8192
        || typeof model !== 'string' || model.length > 512 || /[\x00-\x1f\x7f]/u.test(model)) {
        throw new MeetingError('dsh-meeting-anywhere/input', '请检查 ASR 服务、端点和模型 ID。');
    }
    const address = endpointAddress(endpoint.trim());
    if (mode === 'custom' && !address)
        throw new MeetingError('dsh-meeting-anywhere/input', '请填写自定义 ASR 服务的完整转写端点。');
    if (key !== undefined && (typeof key !== 'string' || key.length > 8192 || /[^\x21-\x7e]/u.test(key.trim()))) {
        throw new MeetingError('dsh-meeting-anywhere/input', 'ASR Key 无效，请检查是否含有空格或换行。');
    }
    if (key?.trim() && !address)
        throw new MeetingError('dsh-meeting-anywhere/input', '请为此 ASR Key 指定自定义端点。');
    // Bind the key and its endpoint in the same host credential record. The
    // credential provider serializes mutations and commits the record atomically.
    try {
        await ctx.credentials.modifyRecord(storeKey, async (previous) => {
            const old = unpack(previous);
            const secret = key === undefined ? (old.endpoint === address ? old.key : undefined) : key.trim();
            return {
                kind: 'api-key', ...(secret ? { key: secret } : {}),
                env: { DSH_MEETING_ASR_MODE: mode, ...(address && { DSH_MEETING_ASR_ENDPOINT: address }),
                    ...(model.trim() && { DSH_MEETING_ASR_MODEL: model.trim() }) },
            };
        });
    }
    catch {
        throw credentialsError();
    }
}
export async function resolveAsrConnection(ctx, officialKey) {
    const stored = await read(ctx);
    if (stored.mode === 'deepseek')
        return { mode: 'deepseek', endpoint: ASR_URL, key: await officialKey() };
    const endpoint = endpointAddress(stored.endpoint);
    if (!endpoint)
        throw new MeetingError('dsh-meeting-anywhere/input', '请填写自定义 ASR 服务的完整转写端点。');
    return { mode: 'custom', endpoint, model: stored.model || undefined, key: stored.key };
}
