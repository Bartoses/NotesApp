"use client";
import { useEffect, useRef, useState } from "react";
import { allowGoogle } from "@/lib/add";
import type { GoogleFeed } from "@/lib/google";
import type { Note, Suggestion } from "@/lib/types";
import { Icon } from "./icons";
import { useChecks, type Accounts, type Check, type Side } from "./useCalendar";

const time = (t: string) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

/** Every date found in one note, with what the calendar already has, and one button for the rest. */
export function FoundSheet({
  note,
  list,
  side: first,
  online,
  suggestions,
  feed,
  accounts,
  onAdd,
  onClear,
  onOpen,
  onClose,
}: {
  note: Note;
  list: Suggestion[];
  side: Side;
  online: boolean;
  suggestions: Suggestion[];
  feed: GoogleFeed | null;
  accounts: Accounts;
  onAdd: (list: Suggestion[], account: string) => Promise<string>; // what went wrong, if anything
  onClear: (list: Suggestion[]) => Promise<void>;
  onOpen: (s: Suggestion) => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const [picked, setSide] = useState<Side | null>(null);
  const side = picked ?? first;
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const [again, setAgain] = useState(0);
  const checks = useChecks(list, suggestions, feed, again);
  const account = accounts.account(side);
  const options = accounts.options(side);
  const looking = note.status === "pending" || note.status === "processing";

  const kind = (c: Check) => (c.state === "done" ? c.found?.kind : undefined);
  const there = list.filter((_, n) => kind(checks[n]) === "same");
  const open = list.filter((_, n) => {
    const c = checks[n];
    return c.state === "done" && !c.found && !c.sent;
  });
  const seen = checks.map((c) => (c.state === "done" ? c.seen : null)).find(Boolean);
  const direct = !!seen?.canAdd.includes(account);
  const connected = !!seen && (seen.accounts.includes(account) || seen.failed.includes(account));
  const checking = checks.some((c) => c.state === "checking");

  const says = (c: Check): [string, string] => {
    if (c.state === "none") return ["Needs a date", "soon"];
    if (c.state !== "done") return ["Checking your calendar…", ""];
    if (c.found?.kind === "same") return ["Already in your calendar", "there"];
    if (c.found?.kind === "busy") return [`Overlaps ${c.found.event.title}, ${time(c.found.event.start)}`, "soon"];
    if (c.found) return [`Something similar that day: ${c.found.event.title}`, "soon"];
    if (c.sent) return ["You added this before. Check it's not there already.", "soon"];
    return c.seen ? ["Free", ""] : ["Couldn't check your calendar", "soon"];
  };
  async function run(work: () => Promise<string | void>) {
    setBusy(true);
    setProblem("");
    try {
      setProblem((await work()) ?? "");
    } catch (x) {
      setProblem(x instanceof Error ? x.message : "That didn't work. Try again.");
    } finally {
      setAgain((n) => n + 1);
      setBusy(false);
    }
  }

  return (
    <div className="sheet low" onClick={onClose}>
      <div className="actions event-form" role="dialog" aria-modal="true" aria-label="Dates found" ref={ref} tabIndex={-1} onClick={(x) => x.stopPropagation()}>
        <div className="actions-head">
          <b className="grow">{looking && !list.length ? "Finding the dates" : list.length ? `${list.length} ${list.length === 1 ? "date" : "dates"} found` : "No new dates"}</b>
          <button className="icon-btn" onClick={onClose} aria-label="Close" type="button">
            <Icon name="close" size={20} />
          </button>
        </div>
        {!list.length && (
          <div className="muted small" role="status">
            {!looking ? (note.status === "error" ? "SB couldn't read this note just now. It's saved, and SB will try again." : "Your note is saved. Dates you've already added or turned down aren't offered again.") : online ? <span className="pulse">Your note is saved. This takes a few seconds.</span> : "You're offline. Your note is saved, and the dates will be in Review when you're back online."}
          </div>
        )}
        {list.length > 0 && (
          <>
            <div className="seg" role="group" aria-label="Calendar">
              {(["personal", "work"] as const).map((s) => (
                <button key={s} aria-pressed={side === s} onClick={() => setSide(s)} type="button">
                  {s === "work" ? "Work" : "Personal"}
                </button>
              ))}
            </div>
            {options.length > 1 && (
              <select aria-label="Google account" value={account} onChange={(x) => accounts.choose(side, x.target.value)}>
                {[...new Set([account, ...options])].map((o) => <option key={o}>{o}</option>)}
              </select>
            )}
            <ul className="found-list">
              {list.map((s, n) => {
                const [text, tone] = says(checks[n]);
                const at = s.date ? new Date(`${s.date}T${s.time ?? "12:00"}`) : null;
                return (
                  <li key={s.id}>
                    <button onClick={() => onOpen(s)} aria-label={`Open ${s.title}`} type="button">
                      <span className="found-day">
                        {at ? <>{at.toLocaleDateString([], { month: "short" })}<b>{at.getDate()}</b></> : <Icon name="calendar" size={20} />}
                      </span>
                      <span className="grow">
                        <b>{s.title}</b>
                        <span className="muted">{at ? `${at.toLocaleDateString([], { weekday: "long" })}, ${s.time ? time(`${s.date}T${s.time}`) : "all day"}` : "No date yet"}</span>
                        <span className={tone}>{tone === "there" && <Icon name="check" size={16} />}{text}</span>
                      </span>
                      <Icon name="next" size={16} />
                    </button>
                  </li>
                );
              })}
            </ul>
            {!checking && !direct && open.length > 0 && <div className="muted small">{connected ? "Google needs your OK once before SB can add events for you." : seen ? `${account || `Your ${side} calendar`} isn't connected. Tap a date to add it in Google.` : "Tap a date to check and add it yourself."}</div>}
            {problem && <div className="small danger" role="alert">{problem}</div>}
            {checking || busy ? (
              <button className="primary big" disabled type="button">
                {busy ? "Adding…" : "Checking your calendar…"}
              </button>
            ) : open.length && connected && !direct ? (
              <button className="primary big" onClick={() => void run(allowGoogle)} type="button">
                Let SB add events
              </button>
            ) : open.length && direct ? (
              <button className="primary big" onClick={() => void run(() => onAdd(open, account))} type="button">
                {open.length === 1 ? (list.length === 1 ? "Add to calendar" : "Add the free one") : open.length === list.length ? `Add all ${open.length}` : `Add the ${open.length} that are free`}
              </button>
            ) : there.length === list.length ? (
              <button className="primary big" onClick={() => void run(() => onClear(there))} type="button">
                OK, nothing to add
              </button>
            ) : null}
          </>
        )}
      </div>
    </div>
  );
}
