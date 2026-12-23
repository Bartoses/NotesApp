"use client";
import { useState } from "react";
import { deleteNote, MAX_ATTEMPTS, requeue, updateNoteBody } from "@/lib/brain";
import type { Item, Note, Project } from "@/lib/types";
import { ItemRow } from "./ui";

export function NoteDetail({
  note,
  items,
  projects,
  onClose,
  onToggle,
  onOpenProject,
  reload,
  onMsg,
}: {
  note: Note;
  items: Item[];
  projects: Project[];
  onClose: () => void;
  onToggle: (i: Item) => void;
  onOpenProject: (id: string) => void;
  reload: () => void;
  onMsg: (m: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [body, setBody] = useState(note.body);
  const pmap = new Map(projects.map((p) => [p.id, p]));
  const mine = items.filter((i) => i.noteId === note.id);

  return (
    <div className="sheet" onClick={onClose}>
      <div className="sheet-inner" onClick={(e) => e.stopPropagation()}>
        <div className="row-between">
          <button className="link" onClick={onClose} type="button">
            ← Back
          </button>
          <div className="row">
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
        <h2>{note.title}</h2>
        <div className="item-meta">
          <span className="muted">{new Date(note.createdAt).toLocaleString()}</span>
          <span className="tag">{note.source}</span>
          {note.area && <span className="tag">{note.area}</span>}
          {note.tags.map((t) => (
            <span key={t} className="tag">
              #{t}
            </span>
          ))}
        </div>
        {note.projects.length > 0 && (
          <div className="item-meta">
            {note.projects.map((id) => {
              const p = pmap.get(id);
              return p ? (
                <button key={id} className="chip" style={{ borderColor: p.color, color: p.color }} onClick={() => onOpenProject(id)} type="button">
                  {p.name}
                </button>
              ) : null;
            })}
          </div>
        )}
        {note.status !== "processed" && (
          <div className="card banner">
            {note.status === "error"
              ? `Couldn't organize: ${note.error} ${(note.attempts ?? 0) < MAX_ATTEMPTS ? "It will retry automatically." : "It stopped retrying."}`
              : "Waiting to be organized."}{" "}
            <button
              className="small"
              onClick={async () => {
                await requeue(note);
                reload();
              }}
              type="button"
            >
              Organize now
            </button>
          </div>
        )}
        {note.secretsRemoved > 0 && <div className="card banner">🔒 {note.secretsRemoved} secret(s) were removed from this note. Rotate them if they were real.</div>}
        {note.summary && <p className="summary">{note.summary}</p>}
        {mine.length > 0 && (
          <section>
            <h3>Pulled from this note</h3>
            {mine.map((i) => (
              <ItemRow key={i.id} item={i} project={i.projectId ? pmap.get(i.projectId) : undefined} onToggle={() => onToggle(i)} />
            ))}
          </section>
        )}
        <h3>Note</h3>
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
          <div className="pre note-body">{note.body}</div>
        )}
      </div>
    </div>
  );
}
