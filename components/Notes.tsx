"use client";
import { useMemo, useState } from "react";
import type { Item, Note, Project } from "@/lib/types";
import { byImportance } from "@/lib/focus";
import { Paged } from "./Paged";
import { ItemRow } from "./ui";

export function NoteRow({ note, projects, onOpen }: { note: Note; projects?: Map<string, Project>; onOpen: () => void }) {
  const status = { pending: "Waiting", processing: "Organizing…", error: "Needs a retry", processed: "" }[note.status];
  const first = projects?.get(note.projects[0]);
  return (
    <button className="note-row" onClick={onOpen} type="button">
      <span className="row-between">
        <strong>{note.title}</strong>
        <span className={`status ${note.status}`}>{status || new Date(note.createdAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}</span>
      </span>
      {first && (
        <span className="item-meta">
          <span className="chip">
            <i className="dot" style={{ background: first.color }} />
            {first.name}
          </span>
        </span>
      )}
    </button>
  );
}

/** Every note, with search across notes and to-dos. Works offline. */
export function Notes({ notes, items, projects, focus, onOpenNote, onToggle, onOpenItem, onExport }: { notes: Note[]; items: Item[]; projects: Project[]; onOpenNote: (id: string) => void; onToggle: (i: Item) => void; onOpenItem: (i: Item) => void; onExport: () => void; focus?: boolean }) {
  const [q, setQ] = useState("");
  const pmap = useMemo(() => new Map(projects.map((p) => [p.id, p])), [projects]);
  const terms = q.toLowerCase().split(/\s+/).filter(Boolean);
  const has = (s: string) => {
    const low = s.toLowerCase();
    return terms.every((t) => low.includes(t));
  };
  const names = (ids: (string | undefined)[]) => ids.map((id) => (id && pmap.get(id)?.name) || "").join(" ");
  const found = terms.length ? notes.filter((n) => has(`${n.title} ${n.summary ?? ""} ${n.body} ${n.tags.join(" ")} ${names(n.projects)}`)) : notes;
  const tasks = terms.length ? items.filter((i) => i.status !== "dismissed" && has(`${i.text} ${i.person ?? ""} ${names([i.projectId])}`)).sort(byImportance) : [];

  return (
    <div className="view">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes, to-dos and people" aria-label="Search" autoFocus={focus} />
      {tasks.length > 0 && (
        <section>
          <h2>To-dos</h2>
          <Paged key={q} list={tasks} size={5} label="to-dos">
            {(i) => <ItemRow key={i.id} item={i} project={i.projectId ? pmap.get(i.projectId) : undefined} onToggle={() => onToggle(i)} onOpen={() => onOpenItem(i)} />}
          </Paged>
        </section>
      )}
      {terms.length > 0 && found.length > 0 && <h2>Notes</h2>}
      <div className="notes">
        <Paged key={q} list={found} size={8} label="notes">
          {(n) => <NoteRow key={n.id} note={n} projects={pmap} onOpen={() => onOpenNote(n.id)} />}
        </Paged>
      </div>
      {found.length + tasks.length === 0 && <p className="empty">{terms.length ? `Nothing matches "${q}".` : "No notes yet. Tap the mic to add one."}</p>}
      {notes.length > 0 && !terms.length && (
        <button className="link" onClick={onExport} type="button">
          Copy for AI
        </button>
      )}
    </div>
  );
}
