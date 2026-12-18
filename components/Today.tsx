"use client";
import { todayISO } from "@/lib/brain";
import type { Item, Project } from "@/lib/types";
import { ItemRow } from "./ui";

const PRIO = { high: 0, medium: 1, low: 2 } as const;

export function Today({
  items,
  projects,
  onToggle,
  onDismiss,
  onOpenNote,
  onOpenProject,
  onOpenPerson,
}: {
  items: Item[];
  projects: Project[];
  onToggle: (i: Item) => void;
  onDismiss: (i: Item) => void;
  onOpenNote: (id: string) => void;
  onOpenProject: (id: string) => void;
  onOpenPerson: (name: string) => void;
}) {
  const pmap = new Map(projects.map((p) => [p.id, p]));
  const today = todayISO();
  const open = items.filter((i) => i.status === "open");
  const sort = (a: Item, b: Item) => (a.due ?? "9999").localeCompare(b.due ?? "9999") || PRIO[a.priority] - PRIO[b.priority];

  const dueNow = open.filter((i) => i.due && i.due <= today && i.type !== "idea").sort(sort);
  const dueIds = new Set(dueNow.map((i) => i.id));
  const focus = open.filter((i) => !dueIds.has(i.id) && i.priority === "high" && i.type === "action").sort(sort);
  const focusIds = new Set(focus.map((i) => i.id));
  const followUps = open.filter((i) => i.type === "follow_up" && !dueIds.has(i.id));
  const fuIds = new Set(followUps.map((i) => i.id));
  const upcoming = open
    .filter((i) => !dueIds.has(i.id) && !focusIds.has(i.id) && !fuIds.has(i.id) && i.due && i.due > today)
    .sort(sort)
    .slice(0, 15);
  const byPerson = new Map<string, Item[]>();
  for (const f of followUps) {
    const k = f.person ?? "Someone";
    byPerson.set(k, [...(byPerson.get(k) ?? []), f]);
  }
  const doneToday = items.filter((i) => i.status === "done" && new Date(i.createdAt).toISOString().slice(0, 10) <= today).length;

  const row = (i: Item) => (
    <ItemRow
      key={i.id}
      item={i}
      project={i.projectId ? pmap.get(i.projectId) : undefined}
      onToggle={() => onToggle(i)}
      onDismiss={() => onDismiss(i)}
      onOpenNote={() => onOpenNote(i.noteId)}
      onOpenProject={i.projectId ? () => onOpenProject(i.projectId!) : undefined}
    />
  );

  if (open.length === 0)
    return (
      <div className="view">
        <p className="empty">Nothing open. {doneToday ? "Nice work." : "Capture a note and SB will pull out your to-dos."}</p>
      </div>
    );

  return (
    <div className="view">
      <div className="stats">
        <div>
          <b>{open.filter((i) => i.type === "action").length}</b>
          <span>to-dos</span>
        </div>
        <div>
          <b>{followUps.length}</b>
          <span>follow-ups</span>
        </div>
        <div>
          <b>{dueNow.length}</b>
          <span>due now</span>
        </div>
      </div>
      {dueNow.length > 0 && (
        <section>
          <h2>Due today & overdue</h2>
          {dueNow.map(row)}
        </section>
      )}
      {focus.length > 0 && (
        <section>
          <h2>High priority</h2>
          {focus.slice(0, 12).map(row)}
        </section>
      )}
      {byPerson.size > 0 && (
        <section>
          <h2>Waiting on / follow up with</h2>
          {[...byPerson.entries()].map(([person, list]) => (
            <div key={person} className="group">
              <button className="group-head" onClick={() => onOpenPerson(person)} type="button">
                @{person} <span className="muted">{list.length}</span>
              </button>
              {list.map(row)}
            </div>
          ))}
        </section>
      )}
      {upcoming.length > 0 && (
        <section>
          <h2>Coming up</h2>
          {upcoming.map(row)}
        </section>
      )}
    </div>
  );
}
