import { lstat, readFile, readdir, realpath } from 'node:fs/promises';
import { join } from 'node:path';
const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const RECORDING_ID = /^\d{4}-\d{2}-\d{2}_\d{6}_[a-f0-9-]{36}$/;
function isMissing(error) {
    return error.code === 'ENOENT';
}
export async function optionalJson(file) {
    try {
        return JSON.parse(await readFile(file, 'utf8'));
    }
    catch (error) {
        if (!isMissing(error))
            throw error;
    }
}
export async function archiveFolder(root, id) {
    if (!RECORDING_ID.test(id))
        return;
    const directory = join(root, id.slice(0, 10), id);
    try {
        if (await realpath(directory) === directory && (await lstat(directory)).isDirectory())
            return directory;
    }
    catch (error) {
        if (!isMissing(error))
            throw error;
    }
}
export async function readArchivedRecording(folder) {
    const file = join(folder, 'meeting.json');
    try {
        if ((await lstat(file)).isFile())
            return await optionalJson(file);
    }
    catch (error) {
        if (!isMissing(error))
            throw error;
    }
}
async function matchingDirectories(path, pattern) {
    try {
        return (await readdir(path, { withFileTypes: true }))
            .filter(entry => entry.isDirectory() && pattern.test(entry.name)).map(entry => entry.name).sort().reverse();
    }
    catch (error) {
        if (!isMissing(error))
            throw error;
        return [];
    }
}
export async function* archivedRecordings(root, signal) {
    for (const day of await matchingDirectories(root, DAY)) {
        for (const id of await matchingDirectories(join(root, day), RECORDING_ID)) {
            signal?.throwIfAborted();
            if (!id.startsWith(`${day}_`))
                continue;
            try {
                const folder = await archiveFolder(root, id);
                const record = folder && await readArchivedRecording(folder);
                if (record && record.id === id)
                    yield record;
            }
            catch (_) { /* A damaged archive should not hide other recordings. */ }
        }
    }
}
