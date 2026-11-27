import { BYTES_PER_FRAME, SAMPLE_RATE, WAV_HEADER_BYTES } from './protocol.js';
// Bound the memory needed to download a part, independently of the recording length.
const EXPORT_PART_BYTES = 256 * 1024 * 1024;
export function waveParts(chunks, maxPartBytes = EXPORT_PART_BYTES) {
    const parts = [];
    let start = 0;
    let size = WAV_HEADER_BYTES;
    for (let index = 0; index < chunks.length; index++) {
        if (index > start && size + chunks[index].bytes > maxPartBytes) {
            parts.push({ start, end: index });
            start = index;
            size = WAV_HEADER_BYTES;
        }
        size += chunks[index].bytes;
    }
    if (start < chunks.length)
        parts.push({ start, end: chunks.length });
    return parts;
}
export function waveFile(chunks) {
    const size = chunks.reduce((total, chunk) => total + (chunk instanceof Blob ? chunk.size : chunk.byteLength), 0);
    return new Blob([waveHeader(size), ...chunks], { type: 'audio/wav' });
}
export function waveHeader(size) {
    if (size + 36 > 0xffff_ffff)
        throw new RangeError('WAV 文件过大，请分段下载。');
    const header = new ArrayBuffer(WAV_HEADER_BYTES);
    const view = new DataView(header);
    view.setUint32(0, 0x52494646); // RIFF
    view.setUint32(4, size + 36, true);
    view.setUint32(8, 0x57415645); // WAVE
    view.setUint32(12, 0x666d7420); // fmt
    view.setUint32(16, 16, true);
    view.setUint16(20, 1, true); // PCM
    view.setUint16(22, 1, true); // mono
    view.setUint32(24, SAMPLE_RATE, true);
    view.setUint32(28, SAMPLE_RATE * BYTES_PER_FRAME, true);
    view.setUint16(32, BYTES_PER_FRAME, true);
    view.setUint16(34, 16, true);
    view.setUint32(36, 0x64617461); // data
    view.setUint32(40, size, true);
    return header;
}
