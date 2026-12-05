import { isAbsolute, join } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import { archiveFolder, archivedRecordings, readArchivedRecording, RECORDING_ID } from './archive-files.js';
import { recordingTitle, timeLabel } from './transcript.js';
const workspace = process.argv[2];
if (!workspace || !isAbsolute(workspace))
    throw new Error('Meeting MCP requires an absolute workspace path');
const root = join(workspace, 'Recordings');
const server = new McpServer({ name: 'dsh-meeting-anywhere', version: '1.0.0' }, {
    instructions: '从 Meeting-Anywhere 的本地录音档案查找会议转写。先按名称、日期或关键词找到录音，再读取相关段落。回答时用录音名称和发言时间定位原文。',
});
const annotations = { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false };
const recordingId = z.string().regex(RECORDING_ID).describe('录音 ID，来自列出或搜索工具。');
const query = z.string().trim().min(1).max(200);
const offset = z.number().int().nonnegative().default(0);
const limit = z.number().int().min(1).max(40).default(20);
function text(value) {
    return { content: [{ type: 'text', text: JSON.stringify(value) }] };
}
function transcript(record) {
    return Array.isArray(record.transcript) ? record.transcript.filter(line => typeof line?.text === 'string' && line.text.trim()) : [];
}
function reference(record) {
    return { recordingId: record.id, title: recordingTitle(record), date: record.day,
        ...(record.source === 'upload' ? { importedAt: record.startedAt } : { startedAt: record.startedAt }) };
}
function utterance(line, speakers) {
    return { start: line.start, end: line.end, time: timeLabel(line.start), speaker: speakers.get(line.speaker), text: line.text };
}
function page(items, offset, limit) {
    return { items: items.slice(0, limit), nextOffset: items.length > limit ? offset + limit : undefined };
}
async function load(id) {
    const folder = await archiveFolder(root, id);
    const record = folder && await readArchivedRecording(folder);
    if (!record || record.id !== id)
        throw new Error('找不到这份录音。请先列出档案中的录音。');
    return record;
}
async function* selectedRecordings(id, signal) {
    if (id)
        yield await load(id);
    else
        yield* archivedRecordings(root, signal);
}
server.registerTool('list_recordings', {
    title: '列出会议转写',
    description: '按录音名称、日期或 ID 查找含有转写的录音，可分页。',
    inputSchema: { query: query.optional(), offset, limit }, annotations,
}, async ({ query, offset, limit }, { signal }) => {
    const needle = query?.toLowerCase();
    const matches = [];
    let seen = 0;
    for await (const record of archivedRecordings(root, signal)) {
        const ref = reference(record);
        if (needle && ![ref.title, ref.date, ref.recordingId].some(value => value.toLowerCase().includes(needle)))
            continue;
        if (!transcript(record).length || seen++ < offset)
            continue;
        matches.push(ref);
        if (matches.length > limit)
            break;
    }
    return text(page(matches, offset, limit));
});
server.registerTool('search_transcripts', {
    title: '搜索会议内容',
    description: '在全部会议转写或指定录音中搜索关键词，返回匹配的发言、时间与录音名称。',
    inputSchema: { query, recordingId: recordingId.optional(), offset, limit }, annotations,
}, async ({ query, recordingId, offset, limit }, { signal }) => {
    const needle = query.toLowerCase();
    const matches = [];
    let seen = 0;
    for await (const record of selectedRecordings(recordingId, signal)) {
        const ref = reference(record);
        const speakers = new Map(record.speakers?.map(speaker => [speaker.id, speaker.label]));
        for (const line of transcript(record)) {
            signal.throwIfAborted();
            const at = line.text.toLowerCase().indexOf(needle);
            if (at === -1 && !speakers.get(line.speaker)?.toLowerCase().includes(needle))
                continue;
            if (seen++ < offset)
                continue;
            const excerpt = line.text.slice(Math.max(0, at - 200), Math.max(0, at) + needle.length + 300);
            matches.push({ ...ref, ...utterance(line, speakers), text: excerpt });
            if (matches.length > limit)
                return text(page(matches, offset, limit));
        }
    }
    return text(page(matches, offset, limit));
});
server.registerTool('read_transcript', {
    title: '读取会议转写',
    description: '读取指定录音的一页转写。使用返回的 nextOffset 继续阅读。',
    inputSchema: { recordingId, offset, limit }, annotations,
}, async ({ recordingId, offset, limit }, { signal }) => {
    const record = await load(recordingId);
    signal.throwIfAborted();
    const lines = transcript(record);
    const speakers = new Map(record.speakers?.map(speaker => [speaker.id, speaker.label]));
    const linesForPage = lines.slice(offset, offset + limit + 1).map(line => utterance(line, speakers));
    return text({ ...reference(record), ...page(linesForPage, offset, limit) });
});
await server.connect(new StdioServerTransport());
