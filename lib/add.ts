"use client";
import { passcode } from "./brain";
import { forgetDays } from "./day";
import type { Suggestion } from "./types";

export interface Added {
  account: string;
  key: string; // names the event, so a repeated tap or a retry can't add it twice
}
async function call(path: string, method: string, body?: unknown) {
  let res: Response;
  try {
    res = await fetch(path, { method, headers: { "x-sb-passcode": await passcode(), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  } catch {
    throw new Error("You're offline. Try again when you're connected.");
  }
  const j = (await res.json().catch(() => ({}))) as { error?: string; url?: string };
  if (!res.ok) throw new Error(j.error ?? "Google didn't answer. Try again.");
  return j;
}

export async function addToCalendar(e: Suggestion, { account, key }: Added) {
  await call("/api/google/event", "POST", {
    account,
    key,
    title: e.title.trim(),
    date: e.date,
    time: e.time ?? null,
    minutes: e.durationMinutes ?? 60,
    location: e.location ?? "",
    details: e.details.slice(0, 5000),
    timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
  });
  forgetDays();
}
export async function takeBack(a: Added) {
  await call("/api/google/event", "DELETE", a);
  forgetDays();
}
/** Google's own page, where the user lets SB in. */
export async function allowGoogle() {
  location.href = (await call("/api/google/start", "POST")).url!;
}
