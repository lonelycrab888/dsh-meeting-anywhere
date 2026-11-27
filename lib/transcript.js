export function recordingClock(record) {
    return new Intl.DateTimeFormat('zh-CN', {
        timeZone: record.timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    }).format(new Date(record.startedAt));
}
export function recordingTitle(record) {
    return record.title || `${record.day} ${recordingClock(record)}`;
}
export function timeLabel(seconds) {
    const minutes = Math.floor(seconds / 60);
    const short = `${String(minutes % 60).padStart(2, '0')}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;
    return minutes < 60 ? short : `${String(Math.floor(minutes / 60)).padStart(2, '0')}:${short}`;
}
export function transcriptText(recording) {
    const labels = new Map(recording.speakers.map(speaker => [speaker.id, speaker.label]));
    return recording.transcript.filter(line => line.text).map(line => `[${timeLabel(line.start)}–${timeLabel(line.end)}] ${labels.get(line.speaker) ?? '说话人未识别'}\n${line.text}`).join('\n\n');
}
