"use client";
import { todayISO } from "@/lib/brain";
import { byImportance, dayOf, inSomeday, onList } from "@/lib/focus";
import { onDay, type GoogleFeed } from "@/lib/google";
import type { Item, Project } from "@/lib/types";
import { Paged } from "./Paged";
import { EventRow, ItemRow } from "./ui";

interface Lists {
  items: Item[];
  projects: Project[];
  onToggle: (i: Item) => void;
  onOpenItem: (i: Item) => void;
}

/** The days ahead: what's in the calendar, and the to-dos due or coming back. */
export function Upcoming({ items, projects, feed, onToggle, onOpenItem }: Lists & { feed: GoogleFeed | null }) {
  const today = todayISO();
  const days = [1, 2, 3, 4, 5, 6, 7].map((n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    const iso = todayISO(d);
    return {
      iso,
      date: d.getDate(),
      name: n === 1 ? "Tomorrow" : d.toLocaleDateString(undefined, { weekday: "long" }),
      events: feed?.events.filter((e) => onDay(e, iso)) ?? [],
      todos: items.filter((i) => onList(i) && dayOf(i, today) === iso).sort(byImportance),
    };
  });
  const after = items.filter((i) => onList(i) && (dayOf(i, today) ?? "") > days[6].iso).sort((a, b) => dayOf(a, today)!.localeCompare(dayOf(b, today)!));
  const row = (i: Item, dated: boolean) => (
    // The heading already says which day, unless there's also a later deadline.
    <ItemRow key={i.id} item={dated ? i : { ...i, later: null, due: i.due === dayOf(i, today) ? null : i.due }} project={projects.find((p) => p.id === i.projectId)} onToggle={() => onToggle(i)} onOpen={() => onOpenItem(i)} />
  );
  const full = days.filter((d) => d.events.length || d.todos.length);
  return (
    <div className="view upcoming">
      <h1>Upcoming</h1>
      {!full.length && !after.length && <p className="empty">Nothing in the days ahead. To-dos with a date show up here.</p>}
      {full.map((d) => (
        <section key={d.iso} className="day">
          <h2>
            <b>{d.date}</b> {d.name}
          </h2>
          {d.events.map((e) => (
            <EventRow key={e.id} e={e} />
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
