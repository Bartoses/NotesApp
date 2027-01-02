import type { GoogleEvent, GoogleFeed } from "./google";
import type { Suggestion } from "./types";
import { kidDay, type Day, type Weather } from "./weather";

// Times SB suggests keeping for what matters. Nothing reaches the calendar until the user taps Hold.
export const SLOT_KINDS = { family: "Family", fun: "Fun", health: "Health", project: "Side project", home: "Home", rest: "Rest" } as const;
export type SlotKind = keyof typeof SLOT_KINDS;
export const REASONS = { time: "Wrong time", no: "Not interested", done: "Already done" } as const;
export type Reason = keyof typeof REASONS;

export interface Slot {
  id: string;
  kind: SlotKind;
  title: string;
  why: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  start: number; // the same moment, for comparing
  minutes: number;
  status: "new" | "held" | "no";
  heldAt?: number; // when Hold was tapped
  reason?: Reason; // why not, if the user said
  forecast?: { feels: number | null; gust: number | null }; // for something outdoors: what it was planned on
  createdAt: number;
}

export const slotEvent = (s: Slot): Suggestion => ({ id: s.id, noteId: "", kind: "calendar_event", title: s.title, details: "", date: s.date, time: s.time, durationMinutes: s.minutes, status: "pending", createdAt: s.createdAt });
export const slotEnd = (s: Slot) => s.start + s.minutes * 60000;
export const overlaps = (events: GoogleEvent[], start: number, end: number) => events.some((e) => !e.allDay && start < Date.parse(e.end) && end > Date.parse(e.start));

const plain = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
export const titled = (title: string, events: GoogleEvent[]) => events.some((e) => plain(e.title) === plain(title));
/** Did a held time reach the calendar? The user may have moved it to another time there. */
export const inCalendar = (s: Slot, events: GoogleEvent[]) => titled(s.title, events) || overlaps(events, s.start, slotEnd(s));

/** The nearest forecast for time outdoors: the ski area's. */
export const outdoors = (w: Weather | null, date: string): Day | undefined => w?.places.find((p) => p.kind === "ski")?.days.find((d) => d.date === date);
/** The forecast has turned clearly worse than the one the time was picked on. */
function worse(s: Slot, w: Weather | null): boolean {
  const now = s.forecast && outdoors(w, s.date);
  if (!now) return false;
  const was = s.forecast!;
  if (s.kind === "family" && kidDay(now)?.level === "no" && kidDay({ ...now, ...was })?.level !== "no") return true;
  return (now.gust !== null && was.gust !== null && now.gust >= 30 && now.gust >= was.gust + 12) || (now.feels !== null && was.feels !== null && now.feels < 20 && now.feels <= was.feels - 12);
}
const clear = (f: GoogleFeed | null): f is GoogleFeed => !!f?.accounts.length && !f.errors.length;
/** Something took its place in the calendar, or the weather turned. */
export const misfit = (s: Slot, f: GoogleFeed | null, w: Weather | null) => (clear(f) && overlaps(f.events, s.start, slotEnd(s))) || worse(s, w);
/** Hold was tapped, but the calendar doesn't have it. It may have been removed there. Allows the copy on this device a moment to catch up. */
export const unsaved = (s: Slot, f: GoogleFeed | null) => s.status === "held" && clear(f) && f.at > (s.heldAt ?? 0) + 120000 && !inCalendar(s, f.events);

/** Still to decide on and still possible, soonest first. */
export const openSlots = (slots: Slot[], f: GoogleFeed | null = null, w: Weather | null = null, now = Date.now()) =>
  slots.filter((s) => s.start > now && (unsaved(s, f) || (s.status === "new" && !misfit(s, f, w)))).sort((a, b) => a.start - b.start);
/** The Sunday this week began on: a new plan is made once it has passed. */
export function sundayOf(day: string): string {
  const d = new Date(`${day}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() - d.getUTCDay());
  return d.toISOString().slice(0, 10);
}
