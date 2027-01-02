"use client";
import { passcode } from "./brain";
import type { GoogleEvent } from "./google";

export interface DayCheck {
  events: GoogleEvent[];
  accounts: string[]; // calendars that were really looked at
  failed: string[];
  canAdd: string[]; // accounts SB may add events to
}
const recent = new Map<string, { at: number; run: Promise<DayCheck | null> }>();

/** After a change, the next look must be a new one. */
export const forgetDays = () => recent.clear();

/** Looks at the calendars now, for any date. Null when that isn't possible. */
export function checkDay(date: string, fresh = false): Promise<DayCheck | null> {
  const hit = recent.get(date);
  if (!fresh && hit && Date.now() - hit.at < 20000) return hit.run;
  const run = look(date).then((r) => {
    if (!r) recent.delete(date); // try again next time
    return r;
  });
  recent.set(date, { at: Date.now(), run });
  return run;
}
async function look(date: string): Promise<DayCheck | null> {
  const code = await passcode();
  if (!code || !navigator.onLine) return null;
  const from = new Date(`${date}T00:00`);
  const to = new Date(from);
  to.setDate(to.getDate() + 1);
  try {
    const res = await fetch(`/api/google/day?from=${from.getTime()}&to=${to.getTime()}`, { headers: { "x-sb-passcode": code }, signal: AbortSignal.timeout(8000) });
    const seen = res.ok ? ((await res.json()) as DayCheck) : null;
    return seen && seen.accounts.length + seen.failed.length ? seen : null;
  } catch {
    return null;
  }
}
