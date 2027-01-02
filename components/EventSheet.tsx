"use client";
import { useEffect, useRef, useState } from "react";
import { googleCalendarUrl, icsFile, sameEvent, type Found } from "@/lib/calendar";
import { db } from "@/lib/db";
import type { GoogleFeed } from "@/lib/google";
import type { Suggestion } from "@/lib/types";
import { Icon } from "./icons";
import { useAccounts, useCheck, type Check, type Side } from "./useCalendar";

const LENGTHS: [number, string][] = [[15, "15 min"], [30, "30 min"], [45, "45 min"], [60, "1 hour"], [90, "1½ hours"], [120, "2 hours"], [180, "3 hours"], [240, "4 hours"]];

/** What the check found, in one line. Nothing when all is clear. */
export function CheckLine({ check }: { check: Check }) {
  if (check.state !== "done") return null;
  const { found, sent, seen } = check;
  const name = ({ event: e }: Found) => `${e.title}${e.allDay ? "" : `, ${new Date(e.start).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}`}`;
  const text = found
    ? `${{ same: "Already in your calendar", near: "You have something similar that day", busy: "At the same time" }[found.kind]}: ${name(found)}`
    : sent
      ? "You opened this in your calendar before. Check that it isn't there already."
      : !seen
        ? "SB couldn't check your calendar for a copy."
        : seen.failed.length
          ? `SB couldn't check ${seen.failed.join(", ")}.`
          : "";
  return text ? <div className="small taken" role="status">{text}</div> : null;
}

export function saveIcs(s: Suggestion) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([icsFile(s)], { type: "text/calendar" }));
  a.download = `${s.title.replace(/[^\w\- ]/g, "").slice(0, 40) || "event"}.ics`;
  a.click();
}

/** Put anything in the calendar: one short form, filled in as far as SB can. */
export function EventSheet({ start, side: first, filling, suggestions, feed, onClose, onDone }: { start: Suggestion; side: Side; filling?: boolean; suggestions: Suggestion[]; feed: GoogleFeed | null; onClose: () => void; onDone: (message: string) => void }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const [picked, setSide] = useState<Side | null>(null);
  const side = picked ?? first;
  const [typed, setTyped] = useState<Partial<Suggestion>>({});
  const e: Suggestion = { ...start, durationMinutes: start.durationMinutes ?? 60, ...typed };
  const set = (patch: Partial<Suggestion>) => setTyped((x) => ({ ...x, ...patch }));
  const accounts = useAccounts(feed);
  const account = accounts.account(side);
  const options = accounts.options(side);
  const check = useCheck(e, suggestions, feed);
  const same = check.state === "done" && check.found?.kind === "same";
  const ready = Boolean(e.title.trim() && e.date) && check.state === "done";
  const unseen = check.state === "done" && check.seen && account && !check.seen.accounts.includes(account) && !check.seen.failed.includes(account);

  async function finish(message: string) {
    const d = await db();
    await d.put("suggestions", { ...e, title: e.title.trim(), status: "approved" });
    // The same event may be waiting in Review as well.
    for (const s of suggestions) if (s.id !== e.id && s.kind === "calendar_event" && s.status === "pending" && (sameEvent(s, e) || (s.noteId === e.noteId && s.date === e.date && s.time === e.time))) await d.put("suggestions", { ...s, status: "approved" });
    onDone(message);
  }
  const add = (label: string, style: string) =>
    ready ? (
      <a className={style} href={googleCalendarUrl(e, account)} target="_blank" rel="noreferrer" onClick={() => void finish("Press Save in Google Calendar to finish.")}>
        {label}
      </a>
    ) : (
      <button className={style} disabled type="button">
        {!e.title.trim() ? "Add a title" : !e.date ? (filling ? "Finding the date, or pick one" : "Pick a date") : "Checking your calendar…"}
      </button>
    );

  return (
    <div className="sheet low" onClick={onClose}>
      <div className="actions event-form" role="dialog" aria-modal="true" aria-label="Add to calendar" ref={ref} tabIndex={-1} onClick={(x) => x.stopPropagation()}>
        <div className="actions-head">
          <b className="grow">Add to calendar</b>
          <button className="icon-btn" onClick={onClose} aria-label="Close" type="button">
            <Icon name="close" size={20} />
          </button>
        </div>
        <div className="seg" role="group" aria-label="Calendar">
          {(["personal", "work"] as const).map((s) => (
            <button key={s} aria-pressed={side === s} onClick={() => setSide(s)} type="button">
              {s === "work" ? "Work" : "Personal"}
            </button>
          ))}
        </div>
        {options.length > 1 ? (
          <select aria-label="Google account" value={account} onChange={(x) => accounts.choose(side, x.target.value)}>
            {[...new Set([account, ...options])].map((o) => <option key={o}>{o}</option>)}
          </select>
        ) : (
          !options.length && <input key={`${side}${account}`} type="email" aria-label="Google account" placeholder={`Your ${side} Google email`} defaultValue={account} onBlur={(x) => accounts.choose(side, x.target.value)} autoCapitalize="none" />
        )}
        <input aria-label="Title" placeholder="Title" value={e.title} onChange={(x) => set({ title: x.target.value })} />
        <div className="event-when">
          <label>
            <span className="muted small">Date</span>
            <input type="date" value={e.date ?? ""} onChange={(x) => set({ date: x.target.value || null })} />
          </label>
          <label>
            <span className="muted small">{e.time ? "Starts" : "Starts (or all day)"}</span>
            <input type="time" value={e.time ?? ""} onChange={(x) => set({ time: x.target.value || null })} />
          </label>
        </div>
        <CheckLine check={check} />
        {unseen && !same && <div className="muted small">SB can&apos;t see {account}, so look there for a copy.</div>}
        <div className={e.time ? "event-where" : undefined}>
          {e.time && (
            <select aria-label="Length" value={e.durationMinutes!} onChange={(x) => set({ durationMinutes: Number(x.target.value) })}>
              {!LENGTHS.some(([m]) => m === e.durationMinutes) && <option value={e.durationMinutes!}>{e.durationMinutes} min</option>}
              {LENGTHS.map(([m, l]) => <option key={m} value={m}>{l}</option>)}
            </select>
          )}
          <input aria-label="Place" placeholder="Place (optional)" value={e.location ?? ""} onChange={(x) => set({ location: x.target.value || null })} />
        </div>
        <textarea aria-label="Details" placeholder="Details (optional)" rows={2} value={e.details} onChange={(x) => set({ details: x.target.value })} />
        {same ? (
          <>
            <button className="primary big" onClick={() => void finish("OK, nothing added.")} type="button">
              It&apos;s there, don&apos;t add
            </button>
            {add("Add anyway", "btn big")}
          </>
        ) : (
          <>
            {add("Open in Google Calendar", "btn primary big")}
            <button className="ghost big" disabled={!ready} onClick={() => (saveIcs(e), void finish("Open the file to add it to Apple Calendar."))} type="button">
              Apple Calendar
            </button>
          </>
        )}
      </div>
    </div>
  );
}
