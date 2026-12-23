"use client";
import type { Item, Project } from "@/lib/types";
import { Icon, type IconName } from "./icons";

export const TYPE_LABEL: Record<Item["type"], string> = {
  action: "To do",
  follow_up: "Follow up",
  idea: "Idea",
  decision: "Decision",
  question: "Question",
  event: "Event",
  reference: "Reference",
};

const TYPE_ICON: Partial<Record<Item["type"], IconName>> = { idea: "bulb", decision: "check", reference: "bookmark" };

export function ProjectChip({ p, onClick }: { p?: Project; onClick?: () => void }) {
  if (!p) return null;
  return (
    <button className="chip" onClick={onClick} disabled={!onClick} type="button">
      <i className="dot" style={{ background: p.color }} />
      {p.name}
    </button>
  );
}

export function fmtDue(due?: string | null) {
  if (!due) return null;
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const [y, m, d] = due.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const diff = Math.round((dt.getTime() - today.getTime()) / 86400000);
  if (diff === 0) return { label: "Today", cls: "due today" };
  if (diff === 1) return { label: "Tomorrow", cls: "due soon" };
  if (diff < 0) return { label: `${-diff}d overdue`, cls: "due overdue" };
  if (diff < 7) return { label: dt.toLocaleDateString(undefined, { weekday: "short" }), cls: "due soon" };
  return { label: dt.toLocaleDateString(undefined, { month: "short", day: "numeric" }), cls: "due" };
}

export function ItemRow({
  item,
  project,
  onToggle,
  onDismiss,
  onOpenNote,
  onOpenProject,
}: {
  item: Item;
  project?: Project;
  onToggle: () => void;
  onDismiss?: () => void;
  onOpenNote?: () => void;
  onOpenProject?: () => void;
}) {
  const due = fmtDue(item.due);
  const checkable = item.type === "action" || item.type === "follow_up" || item.type === "event" || item.type === "question";
  return (
    <div className={`item ${item.status !== "open" ? "done" : ""} prio-${item.priority}`}>
      {checkable ? (
        <button className="check" onClick={onToggle} aria-label={item.status === "open" ? "Mark done" : "Reopen"} type="button">
          {item.status === "done" && <Icon name="check" size={15} />}
        </button>
      ) : (
        <span className="type-icon" title={TYPE_LABEL[item.type]}>
          <Icon name={TYPE_ICON[item.type] ?? "bookmark"} size={20} />
        </span>
      )}
      <div className="item-body">
        <div className="item-text" onClick={onOpenNote}>
          {item.text}
        </div>
        <div className="item-meta">
          {item.priority === "high" && <span className="tag high">High</span>}
          {item.type !== "action" && <span>{TYPE_LABEL[item.type]}</span>}
          {due && <span className={due.cls}>{due.label}</span>}
          {item.person && <span className="person">@{item.person}</span>}
          <ProjectChip p={project} onClick={onOpenProject} />
        </div>
      </div>
      {onDismiss && item.status === "open" && (
        <button className="icon-btn" onClick={onDismiss} aria-label="Dismiss" type="button">
          <Icon name="close" size={16} />
        </button>
      )}
    </div>
  );
}
