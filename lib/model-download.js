import { execFile } from 'node:child_process';
import { createHash } from 'node:crypto';
import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { MeetingError } from './asr.js';
const runFile = promisify(execFile);
const release = 'https://github.com/k2-fsa/sherpa-onnx/releases/download';
const segmentRepo = 'sherpa-onnx-pyannote-segmentation-3-0';
const embeddingFile = '3dspeaker_speech_eres2net_base_sv_zh-cn_3dspeaker_16k.onnx';
const embeddingRelease = `${release}/speaker-recongition-models/${embeddingFile}`;
const segmentationOnnx = { size: 5_992_913, sha256: '220ad67ca923bef2fa91f2390c786097bf305bceb5e261d4af67b38e938e1079' };
const embeddingOnnx = { size: 39_593_762, sha256: 'f1ee61be04000b50392a63442e5dd9feaea7e81dddd494d3647cf1c3d88a1498' };
// The ModelScope export differs only in ONNX producer_version. Its graph and weights match the release.
const modelScopeEmbedding = { size: 39_593_761, sha256: '1a331345f04805badbb495c775a6ddffcdd1a732567d5ec8b3d5749e3c7a5e4b' };
export const segmentationAsset = {
    name: 'Pyannote 分段模型', filename: 'pyannote-segmentation-3.0.onnx',
    sources: [
        {
            name: 'GitHub', onnx: segmentationOnnx, url: `${release}/speaker-segmentation-models/${segmentRepo}.tar.bz2`,
            archive: { size: 6_958_444, sha256: '24615ee884c897d9d2ba09bb4d30da6bb1b15e685065962db5b02e76e4996488', member: `${segmentRepo}/model.onnx` },
        },
        { name: 'ModelScope', onnx: segmentationOnnx, url: `https://modelscope.cn/models/pengzhendong/${segmentRepo}/resolve/8a675ffbb56eed3748a7b9ca0f2b28efbb15ffeb/model.onnx` },
        { name: 'HF-Mirror', onnx: segmentationOnnx, url: `https://hf-mirror.com/csukuangfj/${segmentRepo}/resolve/9403a6902bb58e3d5ae8c7e77c3422de279db2e0/model.onnx` },
    ],
};
export const embeddingAsset = {
    name: 'ERes2Net 声纹模型', filename: 'speaker-eres2net.onnx',
    sources: [
        { name: 'GitHub', onnx: embeddingOnnx, url: embeddingRelease },
        { name: 'ModelScope', onnx: modelScopeEmbedding, url: `https://modelscope.cn/models/fuyuantech/sherpa-onnx-diarization/resolve/41df6df13f372149cc38a7cfbbc1dcfae6b70c50/${embeddingFile}` },
        { name: 'GH-Proxy', onnx: embeddingOnnx, url: `https://gh-proxy.com/${embeddingRelease}` },
        { name: 'HF-Mirror', onnx: embeddingOnnx, url: `https://hf-mirror.com/csukuangfj/speaker-embedding-models/resolve/7829dca2f727a909e19d85983779c16db91a8f98/${embeddingFile}` },
    ],
};
class SourceError extends Error {
}
function verify(bytes, sha256) {
    if (createHash('sha256').update(bytes).digest('hex') !== sha256)
        throw new SourceError('SHA-256 校验失败');
    return bytes;
}
async function fetchBytes(url, size, lifetime) {
    const stalled = new AbortController();
    const idle = setTimeout(() => stalled.abort(), 20_000).unref();
    const deadline = AbortSignal.timeout(10 * 60_000);
    const signal = AbortSignal.any([lifetime, stalled.signal, deadline]);
    try {
        const response = await fetch(url, { signal });
        if (!response.ok || !response.body)
            throw new SourceError(`HTTP ${response.status}`);
        idle.refresh();
        const reader = response.body.getReader();
        const result = Buffer.allocUnsafe(size);
        let used = 0;
        try {
            for (;;) {
                const { done, value } = await reader.read();
                if (done)
                    break;
                idle.refresh();
                if (used + value.byteLength > size)
                    throw new SourceError('文件大小不符');
                result.set(value, used);
                used += value.byteLength;
            }
        }
        finally {
            reader.releaseLock();
        }
        if (used !== size)
            throw new SourceError('文件不完整');
        return result;
    }
    catch (error) {
        lifetime.throwIfAborted();
        if (stalled.signal.aborted || deadline.aborted || (error instanceof Error && error.name === 'TimeoutError')) {
            throw new SourceError('下载超时');
        }
        if (error instanceof SourceError)
            throw error;
        throw new SourceError('网络连接失败');
    }
    finally {
        clearTimeout(idle);
        stalled.abort(); // Close the response body, including oversized and HTTP error responses.
    }
}
export async function downloadSpeakerModel(asset, stage, lifetime, onAttempt) {
    const failures = [];
    for (const [i, source] of asset.sources.entries()) {
        lifetime.throwIfAborted();
        onAttempt(i === 0 ? `正在从 ${source.name} 下载${asset.name}` : `正在从镜像 ${source.name} 下载${asset.name}`);
        try {
            const file = source.archive ?? source.onnx;
            const bytes = verify(await fetchBytes(source.url, file.size, lifetime), file.sha256);
            if (!source.archive)
                return bytes;
            const tar = join(stage, 'segmentation.tar.bz2');
            await writeFile(tar, bytes, { mode: 0o600 });
            const { stdout } = await runFile('tar', ['-xOf', tar, source.archive.member], {
                encoding: 'buffer', maxBuffer: source.onnx.size + 1, signal: lifetime,
            }).catch(() => { throw new SourceError('模型解包失败'); });
            return verify(stdout, source.onnx.sha256);
        }
        catch (error) {
            lifetime.throwIfAborted();
            if (!(error instanceof SourceError))
                throw error;
            failures.push(`${source.name}（${error.message}）`);
        }
    }
    throw new MeetingError('dsh-meeting-anywhere/models', `${asset.name}下载失败。已尝试 ${failures.join('、')}。请检查网络后点击「准备模型」重试。`);
}
