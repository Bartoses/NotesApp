"use client";
import { useState } from "react";
import { deleteNote, requeue, updateNoteBody, willRetry } from "@/lib/brain";
import type { Item, Note, Priority, Project, Suggestion } from "@/lib/types";
import { waitingUpdates } from "@/lib/updates";
import { Updates } from "./Updates";
import { byImportance, isTask } from "@/lib/focus";
import { Levels } from "./Todos";
import { Paged } from "./Paged";
import { Icon } from "./icons";
import { ItemRow, ProjectChip } from "./ui";

export function NoteDetail({
  note,
  items,
  suggestions,
  projects,
  onClose,
  onToggle,
  onOpenItem,
  onOpenProject,
  onPrioritize,
  onEvent,
  reload,
  onMsg,
}: {
  note: Note;
  items: Item[];
  suggestions: Suggestion[];
  projects: Project[];
  onClose: () => void;
  onToggle: (i: Item) => void;
  onOpenItem: (i: Item) => void;
  onOpenProject: (id: string) => void;
  onPrioritize: (p: Priority) => void;
  onEvent: () => void;
  reload: () => void;
  onMsg: (m: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [original, setOriginal] = useState(false);
  const [body, setBody] = useState(note.body);
  const pmap = new Map(projects.map((p) => [p.id, p]));
  const waiting = new Set(waitingUpdates(suggestions, items));
  const updates = suggestions.filter((s) => s.noteId === note.id && s.kind === "todo_update" && (s.status === "approved" || waiting.has(s)));
  // A reference only repeats the note, which is right here.
  const mine = items.filter((i) => i.noteId === note.id && (i.type !== "reference" || isTask(i))).sort((a, b) => Number(a.status !== "open") - Number(b.status !== "open") || Number(!isTask(a)) - Number(!isTask(b)) || byImportance(a, b));
  const tasks = mine.filter((i) => i.status === "open" && isTask(i));
  const level = tasks.length ? (tasks.every((i) => i.priority === tasks[0].priority) ? tasks[0].priority : undefined) : note.status === "processed" ? undefined : note.pinned?.priority;
  const finished = mine.length > 0 && mine.every((i) => i.status !== "open");
  const long = note.source !== "email" && note.body.length > 500;

  return (
    <div className="sheet" onClick={onClose}>
      <div className="sheet-inner" onClick={(e) => e.stopPropagation()}>
        <div className="row-between">
          <button className="link" onClick={onClose} type="button">
            <Icon name="back" size={16} /> Back
          </button>
          <div className="row">
            <button className="small" onClick={onEvent} aria-label="Calendar" title="Add to calendar" type="button">
              <Icon name="calendar" size={16} /> <span className="roomy">Calendar</span>
            </button>
            <button className="small" onClick={() => setEditing(!editing)} type="button">
              {editing ? "Cancel" : "Edit"}
            </button>
            <button
              className="small danger"
              onClick={async () => {
                if (!confirm("Delete this note and its items?")) return;
                await deleteNote(note.id);
                reload();
                onClose();
              }}
              type="button"
            >
              Delete
            </button>
          </div>
        </div>
        <h1>{note.title}</h1>
        <div className="item-meta">
          <span>{new Date(note.createdAt).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}{note.source === "cursor" && ", from Cursor"}</span>
          {note.projects.map((id) => (
            <ProjectChip key={id} p={pmap.get(id)} onClick={() => onOpenProject(id)} />
          ))}
        </div>
        {!finished && note.status !== "processing" && <Levels value={level} onPick={(p) => p !== level && onPrioritize(p)} />}
        {note.status !== "processed" && (
          <div className="card banner">
            {note.status === "error"
              ? `Couldn't organize: ${note.error} ${willRetry(note) ? "SB will try again by itself." : "SB stopped trying."}`
              : "Waiting to be organized."}{" "}
            <button
              className="small"
              onClick={async () => {
                await requeue(note.id);
                reload();
              }}
              type="button"
            >
              Organize now
            </button>
          </div>
        )}
        {note.secretsRemoved > 0 && <div className="card banner"><Icon name="lock" size={16} /> {note.secretsRemoved} secret(s) were removed from this note. Rotate them if they were real.</div>}
        {long && note.summary && <p>{note.summary}</p>}
        {updates.length > 0 && (
          <section>
            <h3>Updated from this note</h3>
            <Updates list={updates} reload={reload} onMsg={onMsg} />
          </section>
        )}
        {mine.length > 0 && (
          <section>
            <Paged list={mine} label="to-dos">
              {(i) => <ItemRow key={i.id} item={i} hidePriority={!!level} project={note.projects.length > 1 && i.projectId ? pmap.get(i.projectId) : undefined} onToggle={() => onToggle(i)} onOpen={() => onOpenItem(i)} />}
            </Paged>
          </section>
        )}
        {editing ? (
          <>
            <textarea rows={14} value={body} onChange={(e) => setBody(e.target.value)} />
            <button
              className="primary"
              onClick={async () => {
                const removed = await updateNoteBody(note.id, body);
                setEditing(false);
                reload();
                onMsg(`Saved. Re-organizing…${removed?.length ? ` Removed ${removed.length} secrets.` : ""}`);
              }}
              type="button"
            >
              Save & re-organize
            </button>
          </>
        ) : (
          <>
            {mine.length > 0 && (
              <button className="link" onClick={() => setOriginal(!original)} aria-expanded={original} type="button">
                {original ? "Hide original" : "Show original"}
              </button>
            )}
            {(original || !mine.length) && <div className="pre note-body">{note.body}</div>}
          </>
        )}
      </div>
    </div>
  );
}
