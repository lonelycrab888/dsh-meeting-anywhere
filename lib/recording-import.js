import { randomUUID } from 'node:crypto';
import { mkdir, open, readdir, realpath, rm } from 'node:fs/promises';
import { join } from 'node:path';
import { MeetingError } from './asr.js';
import { MAX_IMPORT_BYTES, MAX_RECORDING_TITLE } from './protocol.js';
const UUID = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
const SIZE_MESSAGE = '单个录音文件最大支持 4 GiB。';
export function importMetadata(query, request) {
    const requestId = query.get('requestId') ?? '';
    const stamp = query.get('requestedAt') ?? '';
    const date = new Date(stamp);
    if (!UUID.test(requestId) || !/^\d{4}-/.test(stamp) || !Number.isFinite(+date) || date.toISOString() !== stamp) {
        throw new MeetingError('dsh-meeting-anywhere/input', '导入请求编号或时间无效，请重新选择录音。');
    }
    const name = query.get('name') ?? '';
    if (!name.trim() || name.length > 255 || /[/\\\u0000-\u001f\u007f]/u.test(name)) {
        throw new MeetingError('dsh-meeting-anywhere/input', '录音文件名无效，请重命名后重试。');
    }
    const dot = name.lastIndexOf('.');
    const title = Array.from((dot > 0 ? name.slice(0, dot).trim() : '') || name.trim()).slice(0, MAX_RECORDING_TITLE).join('');
    const suffix = name.slice(dot).toLowerCase();
    const length = request.headers.get('content-length');
    const size = length === null ? undefined : Number(length);
    if (length !== null && !/^\d+$/.test(length))
        throw new MeetingError('dsh-meeting-anywhere/audio', '录音文件长度无效。');
    if (size !== undefined && size > MAX_IMPORT_BYTES)
        throw new MeetingError('dsh-meeting-anywhere/size', SIZE_MESSAGE);
    return { requestId, date, name, title, size, suffix: /^\.[a-z0-9]{1,8}$/.test(suffix) ? suffix : '' };
}
export async function privateDirectory(path) {
    await mkdir(path, { recursive: true, mode: 0o700 });
    if (await realpath(path) !== path)
        throw new MeetingError('dsh-meeting-anywhere/workspace', '录音档案目录无效。');
}
export async function importStage(root) {
    const base = join(root, '.imports');
    await privateDirectory(base);
    const stage = join(base, process.pid + '-' + randomUUID());
    await mkdir(stage, { mode: 0o700 });
    return stage;
}
export async function cleanInterruptedImports(root) {
    const base = join(root, '.imports');
    if (await realpath(base).catch(() => undefined) !== base)
        return;
    for (const entry of await readdir(base, { withFileTypes: true })) {
        const dash = entry.name.indexOf('-');
        const pid = entry.name.slice(0, dash);
        if (!entry.isDirectory() || !/^[1-9]\d*$/.test(pid) || !UUID.test(entry.name.slice(dash + 1)))
            continue;
        try {
            process.kill(Number(pid), 0);
        }
        catch (error) {
            if (error.code === 'ESRCH') {
                await rm(join(base, entry.name), { recursive: true, force: true, maxRetries: 2 }).catch(() => { });
            }
        }
    }
}
export async function receiveAudio(request, file, expected, signal) {
    signal.throwIfAborted();
    if (!request.body)
        throw new MeetingError('dsh-meeting-anywhere/audio', '请选择有声音内容的录音文件。');
    const handle = file ? await open(file, 'wx', 0o600) : undefined;
    const reader = request.body.getReader();
    const cancel = () => { void reader.cancel().catch(() => { }); };
    let bytes = 0;
    try {
        signal.addEventListener('abort', cancel, { once: true });
        signal.throwIfAborted();
        for (;;) {
            const { done, value } = await reader.read();
            signal.throwIfAborted();
            if (done)
                break;
            bytes += value.byteLength;
            if (bytes > MAX_IMPORT_BYTES)
                throw new MeetingError('dsh-meeting-anywhere/size', SIZE_MESSAGE);
            if (handle)
                await handle.writeFile(value);
        }
        if (!bytes || (expected !== undefined && expected !== bytes)) {
            throw new MeetingError('dsh-meeting-anywhere/audio', '录音文件为空或上传不完整，请重新上传。');
        }
        return bytes;
    }
    catch (error) {
        cancel();
        throw error;
    }
    finally {
        signal.removeEventListener('abort', cancel);
        reader.releaseLock();
        await handle?.close();
    }
}
