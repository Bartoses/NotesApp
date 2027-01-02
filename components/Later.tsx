"use client";
import { useState } from "react";
import { todayISO } from "@/lib/brain";
import { googleCalendarUrl } from "@/lib/calendar";
import { byImportance, dayOf, inSomeday, onList } from "@/lib/focus";
import { onDay, type GoogleFeed } from "@/lib/google";
import type { Item, Project } from "@/lib/types";
import type { Weather } from "@/lib/weather";
import { openSlots, REASONS, unsaved, type Reason, type Slot } from "@/lib/week";
import { Icon } from "./icons";
import { Paged } from "./Paged";
import { EventRow, ItemRow, WhyNot } from "./ui";

interface Lists {
  items: Item[];
  projects: Project[];
  onToggle: (i: Item) => void;
  onOpenItem: (i: Item) => void;
}

/** The next 7 days: the calendar, to-dos due or coming back, and times SB suggests keeping. */
export function MyWeek({ items, projects, feed, weather, slots, onToggle, onOpenItem, onPlan, onSlot }: Lists & { feed: GoogleFeed | null; weather: Weather | null; slots: Slot[] | null; onPlan: () => Promise<void>; onSlot: OnSlot }) {
  const [busy, setBusy] = useState(false);
  const [asked, setAsked] = useState<string | null>(null); // just turned down: may say why
  const today = todayISO();
  const ideas = openSlots(slots ?? [], feed, weather);
  const declined = slots?.find((s) => s.id === asked && s.status === "no" && !s.reason);
  const answer: OnSlot = (s, status, reason) => {
    setAsked(status === "no" && !reason ? s.id : null);
    onSlot(s, status, reason);
  };
  const days = [0, 1, 2, 3, 4, 5, 6, 7].map((n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    const iso = todayISO(d);
    // Today has its own screen, so here it only shows up for a suggested time.
    const events = n ? (feed?.events.filter((e) => onDay(e, iso)) ?? []) : [];
    return {
      iso,
      date: d.getDate(),
      name: n < 2 ? ["Today", "Tomorrow"][n] : d.toLocaleDateString(undefined, { weekday: "long" }),
      plan: [...events.map((e) => ({ at: e.allDay ? 0 : Date.parse(e.start), e, s: null })), ...[...ideas, ...(declined ? [declined] : [])].filter((s) => s.date === iso).map((s) => ({ at: s.start, e: null, s }))].sort((a, b) => a.at - b.at),
      todos: n ? items.filter((i) => onList(i) && dayOf(i, today) === iso).sort(byImportance) : [],
    };
  });
  const after = items.filter((i) => onList(i) && (dayOf(i, today) ?? "") > days[7].iso).sort((a, b) => dayOf(a, today)!.localeCompare(dayOf(b, today)!));
  const row = (i: Item, dated: boolean) => (
    // The heading already says which day, unless there's also a later deadline.
    <ItemRow key={i.id} item={dated ? i : { ...i, later: null, due: i.due === dayOf(i, today) ? null : i.due }} project={projects.find((p) => p.id === i.projectId)} onToggle={() => onToggle(i)} onOpen={() => onOpenItem(i)} />
  );
  const full = days.filter((d) => d.plan.length || d.todos.length);
  return (
    <div className="view upcoming">
      <div className="row-between">
        <h1>My week</h1>
        {slots && (
          <button
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void onPlan().finally(() => setBusy(false));
            }}
            type="button"
          >
            {busy ? "Planning…" : ideas.length ? "Plan again" : "Plan my week"}
          </button>
        )}
      </div>
      {busy && <p className="muted small">SB is looking for time for what matters to you. This can take a minute.</p>}
      {!full.length && !after.length && <p className="empty">Nothing in the days ahead. To-dos with a date show up here.</p>}
      {full.map((d) => (
        <section key={d.iso} className="day">
          <h2>
            <b>{d.date}</b> {d.name}
          </h2>
          {d.plan.map(({ e, s }) => (s === declined && s ? (
            <WhyNot key={s.id} about={s.title} options={REASONS} onPick={(r) => answer(s, "no", r)} />
          ) : s ? (
            <SlotRow key={s.id} s={s} missing={unsaved(s, feed)} onSlot={answer} />
          ) : <EventRow key={e!.id} e={e!} />
          ))}
          <Paged list={d.todos} size={4} label={`to-dos for ${d.name}`}>
            {(i) => row(i, false)}
          </Paged>
        </section>
      ))}
      {after.length > 0 && (
        <section className="day">
          <h2>After that</h2>
          <Paged list={after} size={5} label="later to-dos">
            {(i) => row(i, true)}
          </Paged>
        </section>
      )}
    </div>
  );
}

type OnSlot = (s: Slot, status: "held" | "no", reason?: Reason) => void;
const length = (min: number) => (min < 60 ? `${min} min` : `${Math.round((min / 60) * 10) / 10} hr`);

/** A time SB suggests. Holding it opens Google Calendar filled in; the user saves it there. */
function SlotRow({ s, missing, onSlot }: { s: Slot; missing: boolean; onSlot: OnSlot }) {
  const event = { id: s.id, noteId: "", kind: "calendar_event", title: s.title, details: "", date: s.date, time: s.time, durationMinutes: s.minutes, status: "pending", createdAt: s.createdAt } as const;
  return (
    <div className="slot">
      <div className="grow">
        <span className="slot-when">
          {new Date(s.start).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}, {length(s.minutes)}
        </span>
        <b>{s.title}</b>
        <p>{missing ? "Not in your calendar yet. Hold it again and press Save there." : s.why}</p>
      </div>
      <a className="btn" href={googleCalendarUrl(event)} target="_blank" rel="noreferrer" onClick={() => onSlot(s, "held")} aria-label={`Hold ${s.title}`}>
        Hold
      </a>
      <button className="icon-btn" onClick={() => onSlot(s, "no")} aria-label={`No thanks: ${s.title}`} type="button">
        <Icon name="close" size={16} />
      </button>
    </div>
  );
}

/** Things worth keeping that nobody has to act on now. */
export function Someday({ items, projects, onToggle, onOpenItem }: Lists) {
  const list = items.filter(inSomeday).sort((a, b) => b.createdAt - a.createdAt);
  return (
    <div className="view">
      <h1>Someday</h1>
      {!list.length && <p className="empty">Ideas from your notes land here. To set a to-do aside, tap it and choose Someday.</p>}
      <Paged list={list} size={8} label="someday">
        {(i) => <ItemRow key={i.id} item={i} hidePriority project={projects.find((p) => p.id === i.projectId)} onToggle={() => onToggle(i)} onOpen={() => onOpenItem(i)} />}
      </Paged>
    </div>
  );
}
