import type { Suggestion } from "./types";

const pad = (n: number) => String(n).padStart(2, "0");

function range(s: Suggestion): { start: string; end: string; allDay: boolean } | null {
  if (!s.date) return null;
  const [y, m, d] = s.date.split("-").map(Number);
  if (!s.time) {
    const next = new Date(y, m - 1, d + 1);
    return {
      start: `${y}${pad(m)}${pad(d)}`,
      end: `${next.getFullYear()}${pad(next.getMonth() + 1)}${pad(next.getDate())}`,
      allDay: true,
    };
  }
  const [hh, mm] = s.time.split(":").map(Number);
  const start = new Date(y, m - 1, d, hh, mm);
  const end = new Date(start.getTime() + (s.durationMinutes ?? 30) * 60000);
  const fmt = (x: Date) =>
    `${x.getFullYear()}${pad(x.getMonth() + 1)}${pad(x.getDate())}T${pad(x.getHours())}${pad(x.getMinutes())}00`;
  return { start: fmt(start), end: fmt(end), allDay: false };
}

/** Opens Google Calendar with the event pre-filled. Nothing is created until you press Save there. */
export function googleCalendarUrl(s: Suggestion): string {
  const p = new URLSearchParams({ action: "TEMPLATE", text: s.title, details: s.details });
  const r = range(s);
  if (r) p.set("dates", `${r.start}/${r.end}`);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

export function icsFile(s: Suggestion): string {
  const r = range(s);
  const esc = (t: string) => t.replace(/([,;\\])/g, "\\$1").replace(/\n/g, "\\n");
  const stamp = new Date().toISOString().replace(/[-:]/g, "").slice(0, 15) + "Z";
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Sean Brain//EN",
    "BEGIN:VEVENT",
    `UID:${s.id}@sean-brain`,
    `DTSTAMP:${stamp}`,
    r ? (r.allDay ? `DTSTART;VALUE=DATE:${r.start}` : `DTSTART:${r.start}`) : `DTSTART;VALUE=DATE:${stamp.slice(0, 8)}`,
    r ? (r.allDay ? `DTEND;VALUE=DATE:${r.end}` : `DTEND:${r.end}`) : "",
    `SUMMARY:${esc(s.title)}`,
    `DESCRIPTION:${esc(s.details)}`,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.join("\r\n");
}

export function mailtoUrl(s: Suggestion): string {
  return `mailto:?subject=${encodeURIComponent(s.title)}&body=${encodeURIComponent(s.details)}`;
}
