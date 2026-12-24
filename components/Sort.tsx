"use client";
import { useState } from "react";
import { byImportance, onList } from "@/lib/focus";
import { PRIORITIES, type Item, type Priority, type Project } from "@/lib/types";
import { withPatch } from "@/lib/updates";
import { Icon } from "./icons";
import { Levels } from "./Todos";
import { fmtDue, PRIORITY_LABEL } from "./ui";

/** Goes through one priority's to-dos, one at a time. */
export function Sort({ level, items, projects, onPut, onOpenNote, onBack }: { level: Priority; items: Item[]; projects: Project[]; onPut: (i: Item) => Promise<void>; onOpenNote: (id: string) => void; onBack: () => void }) {
  // The list is fixed at the start, so a to-do doesn't come round again after it changes.
  const [queue] = useState(() => items.filter((i) => onList(i) && i.priority === level).sort(byImportance).map((i) => i.id));
  const [at, setAt] = useState(0);
  const [past, setPast] = useState<{ at: number; before: Item | null; did: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const byId = new Map(items.map((i) => [i.id, i]));
  let n = at;
  while (n < queue.length && byId.get(queue[n])?.status !== "open") n++; // closed or deleted meanwhile
  const item = byId.get(queue[n]);
  const last = past.at(-1);

  async function go(patch: Partial<Item> | null, did: string) {
    if (!item || busy) return;
    setBusy(true); // a double tap must not decide the next one too
    if (patch) await onPut(withPatch(item, patch));
    setPast([...past, { at: n, before: patch ? item : null, did }]);
    setAt(n + 1);
    setTimeout(() => setBusy(false), 250);
  }
  async function undo() {
    if (!last || busy) return;
    if (last.before) await onPut(last.before);
    setAt(last.at);
    setPast(past.slice(0, -1));
  }

  const due = item && fmtDue(item.due);
  const project = item && projects.find((p) => p.id === item.projectId);
  const count = (did: string) => past.filter((p) => p.did === did).length;
  const done = [...PRIORITIES.map((p) => PRIORITY_LABEL[p]), "Someday", "Done", "Dropped", "Skipped"].filter(count).map((d) => `${count(d)} ${d.toLowerCase()}`);

  return (
    <div className="view sort">
      <div className="row-between">
        <button className="link" onClick={onBack} type="button">
          <Icon name="back" size={20} /> To-dos
        </button>
        {last && (
          <button className="link" onClick={undo} type="button">
            Undo {last.did.toLowerCase()}
          </button>
        )}
      </div>
      {item ? (
        <>
          <div className="sort-bar" role="progressbar" aria-label="Sorted" aria-valuemin={0} aria-valuemax={queue.length} aria-valuenow={n}>
            <i style={{ width: `${(n / queue.length) * 100}%` }} />
          </div>
          <p className="muted small">
            {n + 1} of {queue.length}, now {PRIORITY_LABEL[item.priority].toLowerCase()}
          </p>
          <div className="sort-card" aria-live="polite">
            <b>{item.text}</b>
            <div className="item-meta">
              {due && <span className={due.cls}>{due.label}</span>}
              {project && (
                <span className="chip">
                  <i className="dot" style={{ background: project.color }} />
                  {project.name}
                </span>
              )}
              <button className="link" onClick={() => onOpenNote(item.noteId)} type="button">
                See note
              </button>
            </div>
          </div>
          <Levels onPick={(p) => go({ priority: p }, PRIORITY_LABEL[p])} />
          <div className="sort-more">
            <button onClick={() => go({ status: "done" }, "Done")} type="button">
              Done
            </button>
            <button onClick={() => go({ someday: true, due: null, later: null }, "Someday")} type="button">
              Someday
            </button>
            <button className="danger" onClick={() => go({ status: "dismissed" }, "Dropped")} type="button">
              Drop
            </button>
            <button onClick={() => go(null, "Skipped")} type="button">
              Skip
            </button>
          </div>
        </>
      ) : (
        <>
          <h1>All sorted</h1>
          {done.length > 0 && <p className="lead">{done.join(", ")}.</p>}
          <button className="primary big" onClick={onBack} type="button">
            Back to to-dos
          </button>
        </>
      )}
    </div>
  );
}
