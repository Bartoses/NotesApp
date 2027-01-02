"use client";
import { useState } from "react";
import { HEAD_REASONS, KINDS, lasts, type Head, type HeadKind, type HeadReason } from "@/lib/about";
import { addFromHead, saveAbout, todayISO } from "@/lib/brain";
import { mailtoUrl } from "@/lib/calendar";
import { db, kvGet, kvSet } from "@/lib/db";
import { overlaps } from "@/lib/week";
import type { GoogleFeed } from "@/lib/google";
import type { Item, Suggestion } from "@/lib/types";
import { Icon } from "./icons";
import { WhyNot } from "./ui";

export const asSuggestion = (h: Head): Suggestion => ({ id: h.id, noteId: "", kind: "calendar_event", title: h.subject ?? h.title, details: h.body ?? "", date: h.date, time: h.time, durationMinutes: h.minutes, status: "pending", createdAt: h.createdAt });

function holdDay(date: string) {
  const days = Math.round((Date.parse(date) - Date.parse(todayISO())) / 86400000);
  if (days < 2) return days < 1 ? "today" : "tomorrow";
  return new Date(`${date}T12:00`).toLocaleDateString(undefined, days < 7 ? { weekday: "long" } : { month: "short", day: "numeric" });
}

/** Up to three things SB noticed, each with a reason and one next step. */
export function Heads({ list, all, items, feed, onOpenItem, onMsg, onHold, reload }: { list: Head[]; all: Head[]; items: Item[]; feed: GoogleFeed | null; onOpenItem: (i: Item) => void; onMsg: (m: string, undo?: Head) => void; onHold: (h: Head) => Promise<void>; reload: () => void }) {
  const [ask, setAsk] = useState<HeadKind | null>(null);
  const [asked, setAsked] = useState<string | null>(null); // just dismissed: may say why
  const [holding, setHolding] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const open = list.some((h) => h.id === picked) ? picked : list[0]?.id; // one at a time, to keep Today short
  const declined = all.find((h) => h.id === asked && h.status === "dismissed" && !h.reason);
  if (!list.length && !ask && !declined) return null;

  /** The calendar may have filled up since this was suggested. */
  const taken = (h: Head) => {
    if (!feed || !h.date || !h.time) return false;
    const start = new Date(`${h.date}T${h.time}`).getTime();
    return overlaps(feed.events, start, start + (h.minutes ?? 60) * 60000);
  };

  async function close(h: Head, status: "done" | "dismissed", message: string) {
    await (await db()).put("heads", { ...h, status });
    setAsked(status === "dismissed" ? h.id : null);
    setAsk(null);
    reload();
    onMsg(message, status === "dismissed" ? h : undefined);
  }

  async function why(h: Head, reason: HeadReason) {
    setAsked(null);
    if (reason === "later" && lasts(h)) {
      const d = new Date();
      d.setDate(d.getDate() + 3);
      await (await db()).put("heads", { ...h, status: "new", until: todayISO(d) });
      onMsg("OK. If it's still open, it comes back in 3 days.");
    } else {
      await (await db()).put("heads", { ...h, reason });
      onMsg(`${HEAD_REASONS[reason]}. SB will remember.`);
      if (reason === "no") {
        const since = (await kvGet<number>(`headsKept:${h.kind}`)) ?? 0;
        if (all.some((x) => x.kind === h.kind && x.id !== h.id && x.reason === "no" && x.createdAt > since)) setAsk(h.kind);
      }
    }
    reload();
  }

  return (
    <section className="heads" aria-label="Heads up">
      <h2>Heads up</h2>
      {list.map((h) => {
        const item = h.itemId ? items.find((i) => i.id === h.itemId && i.status === "open") : undefined;
        if (h.id !== open)
          return (
            <button key={h.id} className="head head-line" onClick={() => setPicked(h.id)} aria-expanded={false} type="button">
              <b className="grow">{h.title}</b>
              <Icon name="next" size={16} />
            </button>
          );
        return (
          <div key={h.id} className="head">
            <div className="grow">
              <b>{h.title}</b>
              <p>{h.why}</p>
              {h.day < todayISO() && <span className="head-since">Since {new Date(`${h.day}T12:00`).toLocaleDateString(undefined, Date.parse(todayISO()) - Date.parse(h.day) < 7 * 86400000 ? { weekday: "long" } : { month: "long", day: "numeric" })}</span>}
              {h.action === "open_todo" && item && (
                <button onClick={() => onOpenItem(item)} type="button">
                  Open to-do
                </button>
              )}
              {h.action === "nudge" && (
                <a className="btn" href={mailtoUrl(asSuggestion(h))} onClick={() => close(h, "done", "Draft opened. Add who it's for, then send it yourself.")}>
                  Draft the email
                </a>
              )}
              {h.action === "hold" && taken(h) && <span className="head-since">That time is no longer free.</span>}
              {h.action === "hold" && !taken(h) && (
                <button disabled={holding === h.id} onClick={() => (setHolding(h.id), void onHold(h).finally(() => setHolding(null)))} type="button">
                  Hold {holdDay(h.date!)}
                </button>
              )}
              {h.action === "add_todo" && (
                <button onClick={() => addFromHead(h).then(() => close(h, "done", "Added to your to-dos."))} type="button">
                  Add to-do
                </button>
              )}
            </div>
            <button className="icon-btn" onClick={() => close(h, "dismissed", "Dismissed.")} aria-label={`Dismiss: ${h.title}`} type="button">
              <Icon name="close" size={16} />
            </button>
          </div>
        );
      })}
      {declined && <WhyNot about={declined.title} options={HEAD_REASONS} onPick={(r) => why(declined, r)} />}
      {ask && (
        <div className="head-ask">
          <span className="grow">Stop showing {KINDS[ask]}?</span>
          <button onClick={() => saveAbout(`mute:${ask}`, KINDS[ask]).then(() => (setAsk(null), reload(), onMsg("OK. You can turn it back on in About me.")))} type="button">
            Stop
          </button>
          <button onClick={() => kvSet(`headsKept:${ask}`, Date.now()).then(() => setAsk(null))} type="button">
            Keep
          </button>
        </div>
      )}
    </section>
  );
}
