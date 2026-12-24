"use client";
import { useEffect, useRef, useState } from "react";
import { todayISO } from "@/lib/brain";
import type { Item, Project } from "@/lib/types";
import { Icon } from "./icons";
import { TYPE_LABEL } from "./ui";

/** Everything you can do with one to-do. */
export function ItemSheet({
  item,
  project,
  onChange,
  onOpenNote,
  onClose,
}: {
  item: Item;
  project?: Project;
  onChange: (patch: Partial<Item>, message: string) => void;
  onOpenNote?: () => void;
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
    onChange({ later: day, due: item.due && item.due < day ? day : item.due }, `Back ${label}.`);
  };
  const toMonday = (8 - new Date().getDay()) % 7 || 7;

  return (
    <div className="sheet low" onClick={onClose}>
      <div className="actions" role="dialog" aria-modal="true" aria-label="To-do actions" ref={ref} tabIndex={-1} onClick={(e) => e.stopPropagation()}>
        <div className="actions-head">
          <div className="grow">
            <b>{item.text}</b>
            <span className="muted small">{[TYPE_LABEL[item.type], item.person && `@${item.person}`, project?.name].filter(Boolean).join(", ")}</span>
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
            <div className="actions-row" role="group" aria-label="Put off until">
              <span className="muted small">Put off until</span>
              <button onClick={() => later(1, "tomorrow")} type="button">
                Tomorrow
              </button>
              <button onClick={() => later(toMonday, "on Monday")} type="button">
                Monday
              </button>
            </div>
            <label className="action">
              <Icon name="calendar" size={20} /> <span className="grow">Due date</span>
              <input type="date" value={due} onChange={(e) => setDue(e.target.value)} />
            </label>
            {due !== (item.due ?? "") && (
              <button className="big" onClick={() => onChange({ due: due || null, later: null }, due ? "Due date saved." : "Due date removed.")} type="button">
                {due ? "Save due date" : "Remove due date"}
              </button>
            )}
            <button className="action" onClick={() => (item.priority === "high" ? onChange({ priority: "medium" }, "No longer high priority.") : onChange({ priority: "high" }, "Marked high priority."))} type="button">
              <Icon name="flag" size={20} /> {item.priority === "high" ? "Remove high priority" : "Make high priority"}
            </button>
          </>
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
