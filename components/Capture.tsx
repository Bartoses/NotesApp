"use client";
import { useState } from "react";
import { createNote } from "@/lib/brain";
import type { Note, Project } from "@/lib/types";
import { useDictation } from "./hooks";

export function Capture({
  notes,
  projects,
  online,
  onSaved,
  onOpenNote,
}: {
  notes: Note[];
  projects: Project[];
  online: boolean;
  onSaved: (msg: string) => void;
  onOpenNote: (id: string) => void;
}) {
  const [text, setText] = useState("");
  const [usedMic, setUsedMic] = useState(false);
  const dict = useDictation((t) => {
    setUsedMic(true);
    setText((prev) => (prev && !prev.endsWith("\n") && !prev.endsWith(" ") ? prev + " " : prev) + t);
  });
  const pmap = new Map(projects.map((p) => [p.id, p]));

  async function save() {
    if (!text.trim()) return;
    if (dict.listening) dict.toggle();
    const { removed } = await createNote(text, usedMic ? "dictated" : "typed");
    setText("");
    setUsedMic(false);
    let msg = online ? "Saved. Organizing…" : "Saved on this device. It will be organized when you're back online.";
    if (removed.length) msg += ` Removed ${removed.length} secret${removed.length > 1 ? "s" : ""} (${[...new Set(removed.map((r) => r.label))].join(", ")}). Rotate them if they were real.`;
    onSaved(msg);
  }

  return (
    <div className="view">
      <div className="capture card">
        <textarea
          value={text + (dict.interim ? (text ? " " : "") + dict.interim : "")}
          onChange={(e) => setText(e.target.value)}
          placeholder="Brain dump anything: tasks, ideas, follow-ups, meeting notes… SB will sort it."
          rows={8}
          onKeyDown={(e) => {
            if ((e.metaKey || e.ctrlKey) && e.key === "Enter") save();
          }}
        />
        <div className="capture-actions">
          <button
            className={`mic ${dict.listening ? "on" : ""}`}
            onClick={dict.supported ? dict.toggle : () => alert("This browser has no built-in dictation. Use your keyboard's mic button.")}
            type="button"
            aria-label={dict.listening ? "Stop dictation" : "Start dictation"}
          >
            {dict.listening ? "■ Stop" : "🎙 Dictate"}
          </button>
          <button className="primary" onClick={save} disabled={!text.trim()} type="button">
            Save note
          </button>
        </div>
        {dict.listening && <div className="hint pulse">Listening… speak naturally, tap Stop when done.</div>}
      </div>

      <h2>Recent notes</h2>
      {notes.length === 0 && <p className="empty">No notes yet. Type or dictate your first one above, or import from Apple Notes in Settings.</p>}
      <div className="list">
        {notes.slice(0, 40).map((n) => (
          <button key={n.id} className="note-row card" onClick={() => onOpenNote(n.id)} type="button">
            <div className="note-row-top">
              <strong>{n.title}</strong>
              <span className={`status ${n.status}`}>
                {n.status === "pending" ? "Waiting" : n.status === "processing" ? "Organizing…" : n.status === "error" ? "Retry" : ""}
              </span>
            </div>
            <div className="note-row-sub">{n.summary ?? n.body.slice(0, 140)}</div>
            <div className="item-meta">
              <span className="muted">{new Date(n.createdAt).toLocaleDateString()}</span>
              {n.area && <span className="tag">{n.area}</span>}
              {n.projects.map((id) => {
                const p = pmap.get(id);
                return p ? (
                  <span key={id} className="chip" style={{ borderColor: p.color, color: p.color }}>
                    {p.name}
                  </span>
                ) : null;
              })}
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
