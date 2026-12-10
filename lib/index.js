import { fileURLToPath } from 'node:url';
import { dshHomePath } from '@deepseek-ai/dsh-home-paths';
import { launchEnvironmentOf } from '@deepseek-ai/dsh-launch-environment';
import { resolveDeepSeekApiKey } from '@deepseek-ai/dsh-llm-deepseek';
import { plainOptions, resolveAdapterOptions } from '@deepseek-ai/dsh-llm-deepseek-api-key';
import { ASR_URL, MeetingError, readAudio } from './asr.js';
import { getAsrSettings, setAsrSettings, resolveAsrConnection } from './asr-settings.js';
import { API_PATH, MAX_SPEAKERS_HINT, WORKSPACE_NAME } from './protocol.js';
import { MeetingLibrary } from './recordings.js';
import { generateMeetingReport, listReportModels, validateReportModel } from './report.js';
import { mountMeetingWorkspace } from './workspace.js';
export const name = 'dsh-meeting-anywhere';
export const inject = ['connection', 'credentials', 'llm', 'loader', 'workspaceRegistry'];
export async function modelApiKey(ctx) {
    const provider = ctx.llm.listConfigurableProviders().find(row => row.provider === 'deepseek-official' && row.settingsPath.length === 0);
    const entry = provider && [...ctx.loader.entries()].find(row => row.options.id === provider.settingsNs && row.options.name === '@deepseek-ai/dsh-llm-deepseek-api-key');
    const config = entry?.fiber?.effectiveConfig;
    const fallback = '请在 DSH 的「设置 → 模型 → DeepSeek」中配置官方 API Key，或在启动 DSH 时设置 DEEPSEEK_API_KEY。';
    try {
        const connection = resolveAdapterOptions(config ? plainOptions(config) : {}, launchEnvironmentOf(ctx));
        if (new URL(connection.baseURL).origin !== new URL(ASR_URL).origin) {
            throw new MeetingError('dsh-meeting-anywhere/origin', '请将 DSH 的 DeepSeek 模型 API 地址设为官方地址，以便共用 API Key。');
        }
        const key = await resolveDeepSeekApiKey(ctx, connection.apiKeyEnv);
        if (key)
            return key;
    }
    catch (error) {
        if (error instanceof MeetingError)
            throw error;
        throw new MeetingError('dsh-meeting-anywhere/credential', `无法读取 DeepSeek API Key。${fallback}`);
    }
    throw new MeetingError('dsh-meeting-anywhere/credential', fallback);
}
async function readJson(request) {
    const payload = await request.json().catch(() => undefined);
    if (typeof payload === 'object' && payload !== null && !Array.isArray(payload))
        return payload;
    throw new MeetingError('dsh-meeting-anywhere/input', '请求内容无效。');
}
export async function apply(ctx) {
    const lifetime = new AbortController();
    ctx.effect(() => () => { lifetime.abort(); });
    const workspace = await mountMeetingWorkspace(ctx, dshHomePath(WORKSPACE_NAME));
    const library = new MeetingLibrary(workspace.path, lifetime.signal, () => resolveAsrConnection(ctx, () => modelApiKey(ctx)));
    await library.initialize();
    ctx.inject(['mcpManager'], function meetingMcp(scope) {
        scope.mcpManager.register('dsh_meeting_anywhere', {
            transport: 'stdio',
            command: process.execPath,
            args: [fileURLToPath(new URL('./mcp-server.js', import.meta.url)), workspace.path],
            cwd: workspace.path,
            ...(process.versions.electron ? { env: { ELECTRON_RUN_AS_NODE: '1' } } : {}),
        });
    });
    function route(name, method, handle, requestBody = 'buffered') {
        ctx.effect(() => ctx.connection.fetch.register({
            path: `${API_PATH}/${name}`, methods: [method], requestBody,
            fetch: async (request) => {
                const signal = AbortSignal.any([request.signal, lifetime.signal]);
                const options = { headers: { 'Cache-Control': 'no-store' } };
                try {
                    signal.throwIfAborted();
                    const result = await handle(request, new URL(request.url).searchParams, signal);
                    if (result instanceof Response)
                        return result;
                    if (result === undefined)
                        return new Response(null, { ...options, status: 204 });
                    return Response.json(result, options);
                }
                catch (error) {
                    signal.throwIfAborted();
                    const failure = error instanceof MeetingError ? error : new MeetingError('dsh-meeting-anywhere/internal', '会议操作失败，请重试。');
                    const status = failure.code === 'dsh-meeting-anywhere/missing' ? 404
                        : failure.code === 'dsh-meeting-anywhere/workspace' ? 403
                            : failure.code === 'dsh-meeting-anywhere/size' ? 413
                                : /\/(input|audio)$/.test(failure.code) ? 400 : 502;
                    return Response.json({ error: failure.message, code: failure.code }, { ...options, status });
                }
            },
        }));
    }
    route('config', 'GET', async () => {
        const [{ live, speakerOnly, speakerCount, profiles, reportModel }, asr, modelsReady] = await Promise.all([
            library.settings(), getAsrSettings(ctx), library.models.ready(),
        ]);
        return {
            workspaceId: workspace.id, workspacePath: workspace.path, live, speakerOnly, speakerCount,
            profiles: profiles.map(({ id, name, updatedAt }) => ({ id, name, updatedAt })),
            modelsReady, modelDownloadStatus: library.models.downloadStatus, reportModel, asr,
        };
    });
    route('report-models', 'GET', () => listReportModels(ctx));
    route('service-settings', 'POST', async (request) => {
        const patch = await readJson(request);
        if (Object.keys(patch).length !== 1)
            throw new MeetingError('dsh-meeting-anywhere/input', '请分别保存总结模型和转写服务。');
        if ('asr' in patch)
            return setAsrSettings(ctx, patch.asr);
        if (!('reportModel' in patch))
            throw new MeetingError('dsh-meeting-anywhere/input', '模型设置无效。');
        const model = patch.reportModel;
        if (model === null)
            return library.setPreferences({ reportModel: null });
        if (typeof model !== 'object' || !('provider' in model) || !('modelId' in model)
            || typeof model.provider !== 'string' || !model.provider.trim() || typeof model.modelId !== 'string' || !model.modelId.trim()) {
            throw new MeetingError('dsh-meeting-anywhere/input', '请从列表中选择供应商和模型。');
        }
        const choice = { provider: model.provider, modelId: model.modelId };
        await validateReportModel(ctx, choice);
        await library.setPreferences({ reportModel: choice });
    });
    route('settings', 'POST', async (request) => {
        const { live, speakerOnly, speakerCount } = await readJson(request);
        if (live !== undefined && typeof live !== 'boolean')
            throw new MeetingError('dsh-meeting-anywhere/input', '实时转写设置无效。');
        if (speakerOnly !== undefined && typeof speakerOnly !== 'boolean')
            throw new MeetingError('dsh-meeting-anywhere/input', '录音处理模式无效。');
        if (speakerCount !== undefined && (typeof speakerCount !== 'number' || !Number.isInteger(speakerCount)
            || speakerCount < 0 || speakerCount > MAX_SPEAKERS_HINT)) {
            throw new MeetingError('dsh-meeting-anywhere/input', '预计说话人数设置无效。');
        }
        await library.setPreferences({
            ...(live === undefined ? {} : { live }), ...(speakerOnly === undefined ? {} : { speakerOnly }),
            ...(speakerCount === undefined ? {} : { speakerCount }),
        });
    });
    route('models', 'POST', async () => library.models.prepare());
    route('profile', 'POST', async (request, query, signal) => library.profile(query.get('name'), await readAudio(request, signal)), 'streaming');
    route('remove-profile', 'POST', async (_request, query) => library.removeProfile(query.get('id') ?? ''));
    route('import-audio', 'POST', (request, query, signal) => library.importAudio(request, query, signal), 'streaming');
    route('archives', 'GET', async () => library.list());
    route('rename-recording', 'POST', async (request, query) => {
        const { title } = await readJson(request);
        await library.renameRecording(query.get('id') ?? '', title);
    });
    route('clear-recordings', 'POST', async (request) => {
        const { ids } = await readJson(request);
        return library.clearRecordings(ids);
    });
    route('recording', 'GET', async (_request, query) => library.detail(query.get('id') ?? ''));
    route('report', 'POST', async (_request, query) => {
        const replace = query.get('replace');
        if (replace !== null && replace !== '1')
            throw new MeetingError('dsh-meeting-anywhere/input', '报告生成参数无效。');
        const { reportModel } = await library.settings();
        await library.requestReport(query.get('id') ?? '', replace === '1', (record, signal, rememberSession) => generateMeetingReport(ctx, workspace.id, record, signal, rememberSession, reportModel));
    });
    route('speaker-sample', 'GET', async (_request, query) => library.speakerSample(query.get('id') ?? '', query.get('speaker') ?? ''));
    route('file', 'GET', async (_request, query) => library.download(query.get('id') ?? '', query.get('name') ?? ''));
    route('start', 'POST', async (request) => {
        const { sessionId, timeZone } = await readJson(request);
        if (typeof sessionId !== 'string' || !ctx.workspaceRegistry.get(workspace.id)?.sessionIds.includes(sessionId)) {
            throw new MeetingError('dsh-meeting-anywhere/workspace', '请在 Meeting-Anywhere 工作区的会话中开启录音。');
        }
        return library.begin(sessionId, typeof timeZone === 'string' ? timeZone : Intl.DateTimeFormat().resolvedOptions().timeZone);
    });
    route('chunk', 'POST', async (request, query, signal) => {
        const index = query.get('index');
        if (index === null || !/^\d+$/.test(index))
            throw new MeetingError('dsh-meeting-anywhere/input', '缺少片段编号。');
        await library.append(query.get('id') ?? '', Number(index), await readAudio(request, signal));
    }, 'streaming');
    route('finish', 'POST', async (_request, query) => {
        const mode = query.get('mode');
        if (mode !== null && mode !== 'speakers')
            throw new MeetingError('dsh-meeting-anywhere/input', '录音处理模式无效。');
        await library.finish(query.get('id') ?? '', mode === 'speakers');
    });
    route('upgrade-speakers', 'POST', async (_request, query) => library.upgradeSpeakers(query.get('id') ?? ''));
    route('rename-speaker', 'POST', async (request, query) => {
        const { label, remember } = await readJson(request);
        if (remember !== undefined && typeof remember !== 'boolean')
            throw new MeetingError('dsh-meeting-anywhere/input', '记住声纹设置无效。');
        await library.renameSpeaker(query.get('id') ?? '', query.get('speaker') ?? '', label, remember);
    });
}
