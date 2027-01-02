"use client";
import { useEffect, useRef, useState } from "react";
import { todayISO } from "@/lib/brain";
import { isTask } from "@/lib/focus";
import type { Item, Project } from "@/lib/types";
import { putOff } from "@/lib/updates";
import { Icon } from "./icons";
import { Levels } from "./Todos";
import { PRIORITY_LABEL } from "./ui";

/** Everything you can do with one to-do. */
export function ItemSheet({
  item,
  project,
  onChange,
  onOpenNote,
  onEvent,
  onClose,
}: {
  item: Item;
  project?: Project;
  onChange: (patch: Partial<Item>, message: string) => void;
  onOpenNote?: () => void;
  onEvent: () => void;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  const [due, setDue] = useState(item.due ?? "");
  const open = item.status === "open";

  // Putting off hides it from Focus until that day. A later deadline stays as it is.
  const later = (days: number, label: string) => {
    const d = new Date();
    d.setDate(d.getDate() + days);
    const day = todayISO(d);
    onChange(putOff(item, day), `Back ${label}.`);
  };
  const toMonday = (8 - new Date().getDay()) % 7 || 7;

  return (
    <div className="sheet low" onClick={onClose}>
      <div className="actions" role="dialog" aria-modal="true" aria-label="To-do actions" ref={ref} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="actions-head">
          <div className="grow">
            <b>{item.text}</b>
            <span className="muted small">{project?.name}</span>
          </div>
          <button className="icon-btn" onClick={onClose} aria-label="Close" type="button">
            <Icon name="close" size={20} />
          </button>
        </div>
        <button className="primary big" onClick={() => (open ? onChange({ status: "done" }, "Done.") : onChange({ status: "open" }, "Reopened."))} type="button">
          <Icon name="check" size={20} /> {open ? "Done" : "Reopen"}
        </button>
        {open && (
          <>
            <Levels value={item.priority} onPick={(p) => (p === item.priority && !item.someday ? onClose() : onChange({ priority: p }, `${PRIORITY_LABEL[p]} priority.`))} />
            {item.someday && (
              <button className="big" onClick={() => onChange({ someday: null }, "Back on your list.")} type="button">
                Back to my to-dos
              </button>
            )}
            <div className="actions-row" role="group" aria-label="Put off until">
              <span className="muted small">Put off</span>
              <button onClick={() => later(1, "tomorrow")} type="button">
                Tomorrow
              </button>
              <button onClick={() => later(toMonday, "on Monday")} type="button">
                Monday
              </button>
              {!item.someday && isTask(item) && (
                <button onClick={() => onChange({ someday: true, due: null, later: null }, "Kept for someday.")} type="button">
                  Someday
                </button>
              )}
            </div>
            <label className="action">
              <Icon name="calendar" size={20} /> <span className="grow">Due date</span>
              <span className={due ? "due-box" : "due-box unset"}>
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
              </span>
            </label>
            {due !== (item.due ?? "") && (
              <button className="big" onClick={() => onChange({ due: due || null, later: null }, due ? "Due date saved." : "Due date removed.")} type="button">
                {due ? "Save due date" : "Remove due date"}
              </button>
            )}
          </>
        )}
        {open && (
          <button className="action" onClick={onEvent} type="button">
            <Icon name="calendar" size={20} /> Add to calendar
          </button>
        )}
        {onOpenNote && (
          <button className="action" onClick={onOpenNote} type="button">
            <Icon name="note" size={20} /> Open the note
          </button>
        )}
        {open && (
          <button className="action drop" onClick={() => onChange({ status: "dismissed" }, "Dropped.")} type="button">
            <Icon name="close" size={20} /> Drop it
          </button>
        )}
      </div>
    </div>
  );
}
