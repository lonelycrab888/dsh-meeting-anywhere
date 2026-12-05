import { ASR_LIMIT_SECONDS, SAMPLE_RATE } from './protocol.js';
export function* transcriptionTurns(turns) {
    const limit = SAMPLE_RATE * ASR_LIMIT_SECONDS;
    for (const turn of turns) {
        if (turn.frames <= limit) {
            yield turn;
            continue;
        }
        for (let offset = 0; offset < turn.frames; offset += limit) {
            const frames = Math.min(limit, turn.frames - offset);
            yield { ...turn, frames, frame: turn.frame + offset, start: turn.start + offset / SAMPLE_RATE,
                end: turn.start + (offset + frames) / SAMPLE_RATE };
        }
    }
}
// Both timelines are chronological. A transcript line is indivisible without running ASR again.
function alignTurns(previous, current) {
    let first = 0;
    return previous.map(turn => {
        while (first < current.length && current[first].end <= turn.start)
            first++;
        const overlap = new Map();
        for (let i = first; i < current.length && current[i].start < turn.end; i++) {
            const other = current[i];
            const duration = Math.min(other.end, turn.end) - Math.max(other.start, turn.start);
            overlap.set(other.speaker, (overlap.get(other.speaker) ?? 0) + duration);
        }
        for (const [id, duration] of overlap) {
            if (duration > (turn.end - turn.start) / 2)
                return id;
        }
        return 'unassigned';
    });
}
function concrete(id) { return id !== 'unknown' && id !== 'unassigned'; }
export function reconcilePlan(record, old, fresh) {
    const originalLabels = new Map(old.speakers.map(person => [person.id, person.label]));
    const named = new Map(record.speakers.filter(person => {
        if (person.label !== originalLabels.get(person.id))
            return true;
        if (!concrete(person.id))
            return false;
        const number = /^speaker-(\d+)$/.exec(person.id)?.[1];
        return !number || person.label !== '说话人 ' + number;
    }).map(person => [person.id, person.label]));
    if (record.speakerOnly && !record.transcript.length && !named.size)
        return fresh;
    // ASR slices turns at 120 seconds. Preserve each cached request's time range and speaker.
    const original = record.speakerOnly && !record.transcript.length ? old.turns : [...transcriptionTurns(old.turns)];
    const matches = alignTurns(original, fresh.turns);
    const newLabels = new Map(fresh.speakers.map(person => [person.id, person.label]));
    const candidates = new Map();
    const owners = new Map();
    original.forEach((turn, index) => {
        if (!named.has(turn.speaker))
            return;
        const match = matches[index];
        const ids = candidates.get(turn.speaker) ?? new Set();
        ids.add(match);
        candidates.set(turn.speaker, ids);
        const people = owners.get(match) ?? new Set();
        people.add(turn.speaker);
        owners.set(match, people);
    });
    // Propagate an archived name only for an unambiguous match in both directions.
    // If two names conflict, each keeps its own original annotated turns.
    const namedIds = new Map();
    for (const [id, label] of named) {
        const options = candidates.get(id);
        const match = options?.size === 1 ? [...options][0] : undefined;
        const compatible = match && (match.startsWith('speaker-') || newLabels.get(match) === label || match === id);
        const assigned = match && concrete(match) && owners.get(match)?.size === 1 && compatible ? match : (id.startsWith('archive-') ? id : 'archive-' + id);
        namedIds.set(id, assigned);
        newLabels.set(assigned, label);
    }
    // Keep the old slice order and audio boundaries. Its ASR cache is indexed by slice.
    const useFreshTimeline = record.speakerOnly && !record.transcript.length
        && [...namedIds.values()].every(id => !id.startsWith('archive-'));
    const spokenSlices = new Set(record.transcript.filter(line => line.text.trim()).map(sliceKey));
    const turns = useFreshTimeline ? fresh.turns : original.map((turn, index) => {
        const match = namedIds.get(turn.speaker) ?? matches[index];
        const hadSpeech = concrete(turn.speaker) || spokenSlices.has(sliceKey(turn));
        return { ...turn, speaker: match === 'unknown' && hadSpeech ? 'unassigned' : match };
    });
    const used = new Set([...turns.map(turn => turn.speaker), ...namedIds.values()]);
    const sampleTurns = (fresh.sampleTurns ?? []).filter(turn => used.has(turn.speaker));
    const withSample = new Set(sampleTurns.map(turn => turn.speaker));
    for (const turn of old.sampleTurns ?? old.turns) {
        const speaker = namedIds.get(turn.speaker);
        if (speaker && !withSample.has(speaker))
            sampleTurns.push({ ...turn, speaker });
    }
    newLabels.set('unassigned', '待确认说话人');
    newLabels.set('unknown', '说话人未识别');
    const speakers = [...newLabels].filter(([id]) => used.has(id)).map(([id, label]) => ({ id, label }));
    return { ...fresh, turns, speakers, sampleTurns };
}
export function alignTranscript(record, plan) {
    // Old versions stored the original ASR boundaries as seconds. Match in audio frames.
    const bySlice = new Map(plan.turns.map(turn => [sliceKey(turn), turn.speaker]));
    const fallback = alignTurns(record.transcript, plan.turns);
    return record.transcript.map((line, i) => {
        const speaker = bySlice.get(sliceKey(line)) ?? fallback[i];
        return { ...line, speaker: speaker === 'unknown' && line.text.trim() ? 'unassigned' : speaker };
    });
}
function sliceKey(turn) {
    return Math.round(turn.start * SAMPLE_RATE) + '/' + Math.round(turn.end * SAMPLE_RATE);
}
