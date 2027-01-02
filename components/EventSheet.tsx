"use client";
import { useEffect, useRef, useState } from "react";
import { addToCalendar, allowGoogle, type Added } from "@/lib/add";
import { findInCalendar, googleCalendarUrl, icsFile, nextFree, type Found } from "@/lib/calendar";
import { checkDay } from "@/lib/day";
import { uid } from "@/lib/db";
import type { GoogleEvent, GoogleFeed } from "@/lib/google";
import type { Suggestion } from "@/lib/types";
import { Icon } from "./icons";
import { useCheck, type Accounts, type Check, type Side } from "./useCalendar";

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

const clock = (t: string | number) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

const range = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const span = (a: number, b: number) => range.formatRange(a, b).replace(/, .*/, "");

/** The day as it stands, with the new event in its place, so nothing lands on top of something else. */
function DayList({ e, events }: { e: Suggestion; events: GoogleEvent[] }) {
  const from = e.time ? new Date(`${e.date}T${e.time}`).getTime() : null;
  const to = (from ?? 0) + e.durationMinutes! * 60000;
  const rows = [
    ...events.map((x) => ({ id: x.id, at: x.allDay ? 0 : Date.parse(x.start), time: x.allDay ? "All day" : span(Date.parse(x.start), Date.parse(x.end)), title: x.title, mine: false, clash: from !== null && !x.allDay && Date.parse(x.start) < to && Date.parse(x.end) > from })),
    { id: "new", at: from ?? 0, time: from === null ? "All day" : span(from, to), title: e.title || "New event", mine: true, clash: false },
  ].sort((a, b) => a.at - b.at);
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    const mine = list.current?.querySelector<HTMLElement>(".mine");
    if (mine) list.current!.scrollTop = mine.offsetTop - list.current!.offsetTop - 64; // a full day scrolls: show the part that matters
  }, [from, events.length]);
  return events.length ? (
    <ul ref={list} className="day-list" aria-label="That day">
      {rows.map((r) => (
        <li key={r.id} className={r.mine ? "mine" : r.clash ? "clash" : undefined}>
          <span>{r.time}</span>
          <b>{r.title}</b>
          {r.clash && <em>Overlaps</em>}
        </li>
      ))}
    </ul>
  ) : (
    <div className="muted small">Nothing else that day.</div>
  );
}

/** Put anything in the calendar: one short form, filled in as far as SB can. */
export function EventSheet({
  start,
  side: first,
  filling,
  suggestions,
  feed,
  accounts,
  onClose,
  onDone,
}: {
  start: Suggestion;
  side: Side;
  filling?: boolean;
  suggestions: Suggestion[];
  feed: GoogleFeed | null;
  accounts: Accounts;
  onClose: () => void;
  onDone: (e: Suggestion, message: string, added?: Added) => Promise<void>;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const [picked, setSide] = useState<Side | null>(null);
  const side = picked ?? first;
  const [typed, setTyped] = useState<Partial<Suggestion>>({});
  const e: Suggestion = { ...start, durationMinutes: start.durationMinutes ?? 60, ...typed };
  const set = (patch: Partial<Suggestion>) => setTyped((x) => ({ ...x, ...patch }));
  const account = accounts.account(side);
  const options = accounts.options(side);
  const [again, setAgain] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const key = useRef(uid());
  const check = useCheck(e, suggestions, feed, again);
  const done = check.state === "done" ? check : null;
  const kind = done?.found?.kind;
  const ready = Boolean(e.title.trim() && e.date && done);
  const seen = done?.seen;
  const connected = !!seen && (seen.accounts.includes(account) || seen.failed.includes(account));
  const direct = !!seen?.canAdd.includes(account);
  const free = kind === "busy" ? nextFree(e, done!.events) : null;

  async function add() {
    setBusy(true);
    setProblem("");
    try {
      // Look once more: something may have been added since the form opened.
      const now = await checkDay(e.date!, true);
      const found = now && findInCalendar(e, now.events);
      if (found && found.kind !== "near" && found.event.id !== done?.found?.event.id) return setAgain((n) => n + 1);
      const added = { account, key: key.current };
      await addToCalendar(e, added);
      await onDone(e, "Added to your calendar.", added);
    } catch (x) {
      setProblem(x instanceof Error ? x.message : "That didn't work. Try again.");
    } finally {
      setBusy(false);
    }
  }
  const allow = () => allowGoogle().catch((x: Error) => setProblem(x.message));
  const addButton = (label: string, style: string) =>
    !ready || busy ? (
      <button className={style} disabled type="button">
        {busy ? "Adding…" : !e.title.trim() ? "Add a title" : !e.date ? (filling ? "Finding the date, or pick one" : "Pick a date") : "Checking your calendar…"}
      </button>
    ) : direct ? (
      <button className={style} onClick={add} type="button">
        {label}
      </button>
    ) : (
      <a className={`btn ${style}`} href={googleCalendarUrl(e, account)} target="_blank" rel="noreferrer" onClick={() => void onDone(e, "Press Save in Google Calendar to finish.")}>
        {label === "Add to calendar" ? "Open in Google Calendar" : label}
      </a>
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
        {kind !== "busy" && <CheckLine check={check} />}
        {done && (done.seen || done.events.length > 0) && <DayList e={e} events={done.events} />}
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
        {seen && !direct && (
          <div className="muted small">
            {connected ? "Google needs your OK once before SB can add events for you." : `${account || `Your ${side} calendar`} isn't connected, so SB can't see it or add to it. Look there for a copy.`}
          </div>
        )}
        {problem && <div className="small danger" role="alert">{problem}</div>}
        {kind === "same" ? (
          <>
            <button className="primary big" onClick={() => void onDone(e, "OK, nothing added.")} type="button">
              It&apos;s there, don&apos;t add
            </button>
            {addButton("Add anyway", "big")}
          </>
        ) : kind === "busy" ? (
          <>
            {free && (
              <button className="primary big" onClick={() => set({ time: free })} type="button">
                Move to {clock(`${e.date}T${free}`)}, when you&apos;re free
              </button>
            )}
            {addButton("Add on top anyway", "big")}
          </>
        ) : (
          <>
            {ready && connected && !direct && (
              <button className="primary big" onClick={allow} type="button">
                Let SB add events
              </button>
            )}
            {addButton("Add to calendar", ready && connected && !direct ? "big" : "primary big")}
          </>
        )}
        {!direct && !connected && ready && kind !== "same" && (
          <button className="ghost big" onClick={() => (saveIcs(e), void onDone(e, "Open the file to add it to Apple Calendar."))} type="button">
            Apple Calendar
          </button>
        )}
      </div>
    </div>
  );
}
