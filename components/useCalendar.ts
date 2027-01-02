"use client";
import { useEffect, useState } from "react";
import { dayEvents, findInCalendar, sameEvent, type Found } from "@/lib/calendar";
import { checkDay, type DayCheck } from "@/lib/day";
import { kvGet, kvSet } from "@/lib/db";
import type { GoogleEvent, GoogleFeed } from "@/lib/google";
import type { Suggestion } from "@/lib/types";

export type Side = "personal" | "work";
const isPersonal = (email: string) => /@(gmail|googlemail)\.com$/i.test(email);

/** Which Google account personal and work events go to. The last choice is remembered on this device. */
export function useAccounts(feed: GoogleFeed | null) {
  const [chosen, setChosen] = useState<Partial<Record<Side, string>>>({});
  useEffect(() => {
    kvGet<Partial<Record<Side, string>>>("calendarAccounts").then((c) => c && setChosen(c));
  }, []);
  const options = (side: Side) => {
    const all = feed?.accounts ?? [];
    const fit = all.filter((a) => isPersonal(a) === (side === "personal"));
    return fit.length || side === "work" ? fit : all; // a personal address can have its own domain
  };
  return {
    options,
    account: (side: Side) => chosen[side] || options(side)[0] || "",
    choose: (side: Side, email: string) => {
      const next = { ...chosen, [side]: email.trim() };
      setChosen(next);
      void kvSet("calendarAccounts", next);
    },
  };
}

export type Check = { state: "none" | "checking" } | { state: "done"; found: Found | null; sent: boolean; seen: DayCheck | null; events: GoogleEvent[] };
/** Is each one in the calendar already? Looks live, and falls back on the last copy when offline. */
export function useChecks(list: Suggestion[], all: Suggestion[], feed: GoogleFeed | null, again = 0): Check[] {
  const [days, setDays] = useState<Record<string, { seen: DayCheck | null }>>({});
  const dates = [...new Set(list.flatMap((e) => (e.kind === "calendar_event" && e.date ? [e.date] : [])))].sort().join();
  useEffect(() => {
    let on = true;
    for (const date of dates ? dates.split(",") : []) checkDay(date).then((seen) => on && setDays((d) => ({ ...d, [date]: { seen } })));
    return () => {
      on = false;
    };
  }, [dates, again]);
  return list.map((e) => {
    if (e.kind !== "calendar_event" || !e.date) return { state: "none" };
    const day = days[e.date];
    if (!day) return { state: "checking" };
    const events = dayEvents(e.date, [...(day.seen?.events ?? []), ...(feed?.events ?? []).filter((x) => !day.seen || day.seen.failed.includes(x.account))]);
    const found = findInCalendar(e, events);
    const sent = found?.kind !== "same" && all.some((s) => s.kind === "calendar_event" && s.status === "approved" && s.id !== e.id && sameEvent(s, e));
    return { state: "done", found, sent, seen: day.seen, events };
  });
}
export const useCheck = (e: Suggestion, all: Suggestion[], feed: GoogleFeed | null, again = 0): Check => useChecks([e], all, feed, again)[0];
export type Accounts = ReturnType<typeof useAccounts>;
