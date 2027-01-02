import { onDay, type GoogleEvent } from "./google";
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

/** Opens Google Calendar with the event pre-filled, in the given account. Nothing is created until you press Save there. */
export function googleCalendarUrl(s: Suggestion, account?: string): string {
  const p = new URLSearchParams({ action: "TEMPLATE", text: s.title, details: s.details });
  if (s.location) p.set("location", s.location);
  const r = range(s);
  if (account) p.set("authuser", account);
  if (r) p.set("dates", `${r.start}/${r.end}`);
  return `https://calendar.google.com/calendar/render?${p.toString()}`;
}

type Timed = Pick<Suggestion, "title" | "date" | "time" | "durationMinutes">;
const FILLER = new Set("a an and at the with for to of on in my appointment appt event visit".split(" "));
const words = (t: string) => new Set(t.toLowerCase().split(/[^\p{L}\p{N}]+/u).filter((w) => w && !FILLER.has(w)));
/** Do two titles name the same thing? "Dentist" and "Appointment: Dentist" do. */
export function sameTitle(a: string, b: string): boolean {
  const [x, y] = [words(a), words(b)];
  if (!x.size || !y.size) return a.trim().toLowerCase() === b.trim().toLowerCase();
  return [...x].filter((w) => y.has(w)).length / Math.min(x.size, y.size) >= 0.6;
}
const SOON = 15 * 60000;

export interface Found {
  kind: "same" | "near" | "busy"; // already there; much like it that day; something else at that time
  event: GoogleEvent;
}
/** What the calendar already holds for this: a copy first, then something like it, then a clash. */
export function findInCalendar(s: Timed, events: GoogleEvent[]): Found | null {
  if (!s.date) return null;
  const day = new Date(`${s.date}T00:00`).getTime();
  const next = new Date(`${s.date}T00:00`).setHours(24);
  const from = s.time ? new Date(`${s.date}T${s.time}`).getTime() : null;
  const to = (from ?? 0) + (s.durationMinutes ?? 30) * 60000;
  let near: Found | null = null;
  let busy: Found | null = null;
  for (const event of events) {
    // All-day events are dates, not moments: read them in the user's own time zone.
    const at = new Date(event.allDay ? `${event.start}T00:00` : event.start).getTime();
    const end = new Date(event.allDay ? `${event.end}T00:00` : event.end).getTime();
    if (at >= next || end <= day) continue;
    if (sameTitle(s.title, event.title)) {
      if (from === null || event.allDay || Math.abs(at - from) <= SOON) return { kind: "same", event };
      near ??= { kind: "near", event };
    } else if (from !== null && !event.allDay && at < to && end > from) busy ??= { kind: "busy", event };
  }
  return near ?? busy;
}
/** That day's events, all-day ones first. */
export const dayEvents = (date: string, events: GoogleEvent[]) =>
  events.filter((e) => onDay(e, date)).sort((a, b) => Number(b.allDay) - Number(a.allDay) || Date.parse(a.start) - Date.parse(b.start));
/** The next free start that day, from the time picked on, done by 10 PM. */
export function nextFree(s: Timed, events: GoogleEvent[], now = Date.now()): string | null {
  if (!s.date || !s.time) return null;
  const length = (s.durationMinutes ?? 60) * 60000;
  const last = new Date(`${s.date}T22:00`).getTime() - length;
  const step = 15 * 60000;
  for (let t = Math.ceil(Math.max(new Date(`${s.date}T${s.time}`).getTime(), now) / step) * step; t <= last; t += step)
    if (!events.some((e) => !e.allDay && Date.parse(e.start) < t + length && Date.parse(e.end) > t)) return `${pad(new Date(t).getHours())}:${pad(new Date(t).getMinutes())}`;
  return null;
}

/** The same event suggested twice, from two notes or from one organized again. */
export function sameEvent(a: Timed, b: Timed): boolean {
  if (!a.date || a.date !== b.date || !sameTitle(a.title, b.title)) return false;
  return !a.time || !b.time || Math.abs(Date.parse(`${a.date}T${a.time}Z`) - Date.parse(`${b.date}T${b.time}Z`)) <= SOON;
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
    s.location ? `LOCATION:${esc(s.location)}` : "",
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean);
  return lines.join("\r\n");
}

export function mailtoUrl(s: Suggestion): string {
  return `mailto:?subject=${encodeURIComponent(s.title)}&body=${encodeURIComponent(s.details)}`;
}
