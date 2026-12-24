"use client";
import { useState } from "react";
import { KINDS, type Head, type HeadKind } from "@/lib/about";
import { addFromHead, saveAbout, todayISO } from "@/lib/brain";
import { googleCalendarUrl, mailtoUrl } from "@/lib/calendar";
import { db, kvGet, kvSet } from "@/lib/db";
import type { Item, Suggestion } from "@/lib/types";
import { Icon } from "./icons";

const asSuggestion = (h: Head): Suggestion => ({ id: h.id, noteId: "", kind: "calendar_event", title: h.subject ?? h.title, details: h.body ?? "", date: h.date, time: h.time, durationMinutes: h.minutes, status: "pending", createdAt: h.createdAt });

function holdDay(date: string) {
  const days = Math.round((Date.parse(date) - Date.parse(todayISO())) / 86400000);
  if (days < 2) return days < 1 ? "today" : "tomorrow";
  return new Date(`${date}T12:00`).toLocaleDateString(undefined, days < 7 ? { weekday: "long" } : { month: "short", day: "numeric" });
}

/** Up to three things SB noticed, each with a reason and one next step. */
export function Heads({ list, all, items, onOpenItem, onMsg, reload }: { list: Head[]; all: Head[]; items: Item[]; onOpenItem: (i: Item) => void; onMsg: (m: string, undo?: Head) => void; reload: () => void }) {
  const [ask, setAsk] = useState<HeadKind | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const open = list.some((h) => h.id === picked) ? picked : list[0]?.id; // one at a time, to keep Today short
  if (!list.length && !ask) return null;

  async function close(h: Head, status: "done" | "dismissed", message: string) {
    await (await db()).put("heads", { ...h, status });
    if (status === "dismissed") {
      const since = (await kvGet<number>(`headsKept:${h.kind}`)) ?? 0;
      if (all.filter((x) => x.kind === h.kind && x.id !== h.id && x.status === "dismissed" && x.createdAt > since).length >= 1) setAsk(h.kind);
    }
    reload();
    onMsg(message, status === "dismissed" ? h : undefined);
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
              <Icon name="next" size={18} />
            </button>
          );
        return (
          <div key={h.id} className="head">
            <div className="grow">
              <b>{h.title}</b>
              <p>{h.why}</p>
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
              {h.action === "hold" && (
                <a className="btn" href={googleCalendarUrl(asSuggestion(h))} target="_blank" rel="noreferrer" onClick={() => close(h, "done", "Press Save in Google Calendar to keep it.")}>
                  Hold {holdDay(h.date!)}
                </a>
              )}
              {h.action === "add_todo" && (
                <button onClick={() => addFromHead(h).then(() => close(h, "done", "Added to your to-dos."))} type="button">
                  Add to-do
                </button>
              )}
            </div>
            <button className="icon-btn" onClick={() => close(h, "dismissed", "Dismissed.")} aria-label={`Dismiss: ${h.title}`} type="button">
              <Icon name="close" size={18} />
            </button>
          </div>
        );
      })}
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
