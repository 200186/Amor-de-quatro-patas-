export interface CalendarEventInput {
  id: string;
  title: string;
  description: string;
  dateStr: string; // YYYY-MM-DD
  timeStr?: string; // HH:mm
  durationMinutes?: number;
  location?: string;
}

function normalizeDateStr(dateStr: string): string {
  if (typeof dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())) {
    return dateStr.trim();
  }
  return new Date().toISOString().slice(0, 10);
}

function normalizeTimeStr(timeStr?: string): string {
  if (typeof timeStr === 'string' && /^\d{1,2}:\d{2}$/.test(timeStr.trim())) {
    const [hh, mm] = timeStr.trim().split(':');
    return `${hh.padStart(2, '0')}:${mm.padStart(2, '0')}`;
  }
  return '09:00';
}

function formatIcsDateTime(dateStr: string, timeStr = '09:00'): string {
  const safeDate = normalizeDateStr(dateStr);
  const safeTime = normalizeTimeStr(timeStr);
  const cleanDate = safeDate.replace(/-/g, '');
  const [hh, mm] = safeTime.split(':');
  return `${cleanDate}T${hh}${mm}00`;
}

function addMinutesToIcs(dateStr: string, timeStr = '09:00', minutes = 45): string {
  const safeDate = normalizeDateStr(dateStr);
  const safeTime = normalizeTimeStr(timeStr);
  const [y, m, d] = safeDate.split('-').map(Number);
  const [hh, mm] = safeTime.split(':').map(Number);
  const dt = new Date(y, (m || 1) - 1, d || 1, hh || 9, mm || 0, 0);
  if (Number.isNaN(dt.getTime())) {
    return formatIcsDateTime(safeDate, safeTime);
  }
  dt.setMinutes(dt.getMinutes() + minutes);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${dt.getFullYear()}${pad(dt.getMonth() + 1)}${pad(dt.getDate())}T${pad(dt.getHours())}${pad(dt.getMinutes())}00`;
}

function escapeIcs(text: string): string {
  return (text || '')
    .replace(/\r/g, '')
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/,/g, '\\,')
    .replace(/;/g, '\\;');
}

export function buildIcsContent(events: CalendarEventInput[]): string {
  const nowStamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d+Z$/, 'Z');
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Amor de Quatro Patas//Saude Canina//PT-BR',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
  ];

  for (const ev of events) {
    const safeId = (ev.id || 'ev').replace(/[^a-zA-Z0-9_-]/g, '_');
    const start = formatIcsDateTime(ev.dateStr, ev.timeStr || '09:00');
    const end = addMinutesToIcs(ev.dateStr, ev.timeStr || '09:00', ev.durationMinutes || 45);
    lines.push(
      'BEGIN:VEVENT',
      `UID:${safeId}@amordequatropatas.app`,
      `DTSTAMP:${nowStamp}`,
      `DTSTART:${start}`,
      `DTEND:${end}`,
      `SUMMARY:${escapeIcs(ev.title)}`,
      `DESCRIPTION:${escapeIcs(ev.description)}`,
      ...(ev.location ? [`LOCATION:${escapeIcs(ev.location)}`] : []),
      'BEGIN:VALARM',
      'TRIGGER:-PT24H',
      'ACTION:DISPLAY',
      `DESCRIPTION:Lembrete Amor de Quatro Patas: ${escapeIcs(ev.title)}`,
      'END:VALARM',
      'END:VEVENT'
    );
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n');
}

export function downloadIcsFile(filename: string, events: CalendarEventInput[]): void {
  const content = buildIcsContent(events);
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename.endsWith('.ics') ? filename : `${filename}.ics`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function getGoogleCalendarEventUrl(ev: CalendarEventInput): string {
  const start = formatIcsDateTime(ev.dateStr, ev.timeStr || '09:00');
  const end = addMinutesToIcs(ev.dateStr, ev.timeStr || '09:00', ev.durationMinutes || 45);
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: ev.title,
    dates: `${start}/${end}`,
    details: ev.description,
  });
  if (ev.location) params.set('location', ev.location);
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function getOutlookCalendarEventUrl(ev: CalendarEventInput): string {
  const safeDate = normalizeDateStr(ev.dateStr);
  const safeTime = normalizeTimeStr(ev.timeStr);
  const startIso = `${safeDate}T${safeTime}:00`;
  const [y, m, d] = safeDate.split('-').map(Number);
  const [hh, mm] = safeTime.split(':').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1, hh || 9, mm || 0, 0));
  dt.setUTCMinutes(dt.getUTCMinutes() + (ev.durationMinutes || 45));
  const endIso = Number.isNaN(dt.getTime()) ? startIso : dt.toISOString().slice(0, 19);
  const params = new URLSearchParams({
    path: '/calendar/action/compose',
    rru: 'addevent',
    subject: ev.title,
    startdt: startIso,
    enddt: endIso,
    body: ev.description,
  });
  if (ev.location) params.set('location', ev.location);
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}
