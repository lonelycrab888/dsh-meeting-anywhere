import { mkdir, realpath } from 'node:fs/promises';
import { isAbsolute } from 'node:path';
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol';
import { WORKSPACE_NAME } from './protocol.js';
// DSH 0.4 moved the canonical directory from Workspace.path to its default environment.
function workspaceDirectory(registry, workspace) {
    const { defaultEnvironmentId } = workspace;
    const directory = defaultEnvironmentId && typeof registry.environments?.mainDirectory === 'function'
        ? registry.environments.mainDirectory(defaultEnvironmentId)
        : workspace.path;
    if (typeof directory !== 'string' || !isAbsolute(directory)) {
        throw new Error('Meeting-Anywhere 无法获取工作区的绝对路径，请检查 DSH 工作区配置。');
    }
    return directory;
}
async function restoreSessions(ctx, workspace, workspacePath) {
    const persistence = ctx.get('sessionPersistence');
    if (!persistence)
        return;
    const headers = new Map([...await persistence.list()].reverse().map(({ header }) => [header.id, header]));
    for (const session of ctx.get('sessions')?.list() ?? [])
        headers.set(session.header.id, session.header);
    for (const header of headers.values()) {
        if (!header.cwd || !isAbsolute(header.cwd))
            continue;
        if (await realpath(header.cwd).catch(() => undefined) !== workspacePath)
            continue;
        await workspace.attachSession(header.id).catch(error => {
            ctx.logger.warn(`Meeting-Anywhere could not restore session ${header.id}`, error);
        });
    }
}
export async function mountMeetingWorkspace(ctx, directory) {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const registry = ctx.workspaceRegistry;
    const existing = await registry.resolveByPath(directory);
    const workspace = existing ?? await registry.create(directory, WORKSPACE_NAME);
    const workspacePath = workspaceDirectory(registry, workspace);
    // DSH has no per-Workspace delete hook. Intercept this registry instance for the plugin lifetime.
    ctx.effect(() => {
        const original = registry.delete;
        const saved = Object.getOwnPropertyDescriptor(registry, 'delete');
        const guarded = async function (id) {
            if (id === workspace.id) {
                throw new RemoteError('dsh-meeting-anywhere/workspace-protected', '请通过 Meeting-Anywhere 的档案设置清理录音。工作区由插件管理。', { workspaceId: id });
            }
            return original.call(this, id);
        };
        Object.defineProperty(registry, 'delete', { value: guarded, writable: true, configurable: true });
        return async () => {
            if (Object.getOwnPropertyDescriptor(registry, 'delete')?.value !== guarded)
                return;
            if (saved)
                Object.defineProperty(registry, 'delete', saved);
            else
                Reflect.deleteProperty(registry, 'delete');
            // Registry deletion removes the DSH list entry only. The directory and session logs remain on disk.
            await original.call(registry, workspace.id);
        };
    }, 'Meeting-Anywhere workspace lifetime');
    if (!existing)
        await restoreSessions(ctx, workspace, workspacePath);
    return { workspaceId: workspace.id, workspacePath };
}
