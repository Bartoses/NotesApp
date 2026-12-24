"use client";
import { useMemo, useState } from "react";
import type { Item, Note, Project } from "@/lib/types";
import { ItemRow } from "./ui";

export function NoteRow({ note, projects, onOpen }: { note: Note; projects: Map<string, Project>; onOpen: () => void }) {
  const status = { pending: "Waiting", processing: "Organizing…", error: "Needs a retry", processed: "" }[note.status];
  return (
    <button className="note-row" onClick={onOpen} type="button">
      <span className="row-between">
        <strong>{note.title}</strong>
        <span className={`status ${note.status}`}>{status || new Date(note.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
      </span>
      <span className="note-row-sub">{note.summary ?? note.body.slice(0, 140)}</span>
      <span className="item-meta">
        {note.projects.map((id) => {
          const p = projects.get(id);
          return p ? (
            <span key={id} className="chip">
              <i className="dot" style={{ background: p.color }} />
              {p.name}
            </span>
          ) : null;
        })}
      </span>
    </button>
  );
}

/** Every note, with search across notes and to-dos. Works offline. */
export function Notes({ notes, items, projects, focus, onOpenNote, onToggle, onOpenItem }: { notes: Note[]; items: Item[]; projects: Project[]; onOpenNote: (id: string) => void; onToggle: (i: Item) => void; onOpenItem: (i: Item) => void; focus?: boolean }) {
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(40);
  const pmap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (s: string) => {
    const low = s.toLowerCase();
    return terms.every((t) => low.includes(t));
  };
  const names = (ids: (string | undefined)[]) => ids.map((id) => (id && pmap.get(id)?.name) || "").join(" ");
  const found = terms.length ? notes.filter((n) => has(`${n.title} ${n.summary ?? ""} ${n.body} ${n.tags.join(" ")} ${names(n.projects)}`)) : notes;
  const tasks = terms.length ? items.filter((i) => i.status !== "dismissed" && has(`${i.text} ${i.person ?? ""} ${names([i.projectId])}`)).slice(0, 30) : [];

  return (
    <div className="view">
      <input type="search" value={q} onChange={(e) => (setQ(e.target.value), setLimit(40))} placeholder="Search notes, to-dos and people" aria-label="Search" autoFocus={focus} />
      {tasks.length > 0 && (
        <section>
          <h2>To-dos</h2>
          {tasks.map((i) => (
            <ItemRow key={i.id} item={i} project={i.projectId ? pmap.get(i.projectId) : undefined} onToggle={() => onToggle(i)} onOpen={() => onOpenItem(i)} />
          ))}
        </section>
      )}
      {terms.length > 0 && found.length > 0 && <h2>Notes</h2>}
      <div className="notes">
        {found.slice(0, limit).map((n) => (
          <NoteRow key={n.id} note={n} projects={pmap} onOpen={() => onOpenNote(n.id)} />
        ))}
      </div>
      {found.length > limit && (
        <button onClick={() => setLimit(limit + 60)} type="button">
          Show more
        </button>
      )}
      {found.length + tasks.length === 0 && <p className="empty">{terms.length ? `Nothing matches "${q}".` : "No notes yet. Tap the mic to add one."}</p>}
    </div>
  );
}
