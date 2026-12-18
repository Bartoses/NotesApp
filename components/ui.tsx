"use client";
import type { Item, Project } from "@/lib/types";

export const TYPE_LABEL: Record<Item["type"], string> = {
  action: "To do",
  follow_up: "Follow up",
  idea: "Idea",
  decision: "Decision",
  question: "Question",
  event: "Event",
  reference: "Reference",
};

export const TYPE_ICON: Record<Item["type"], string> = {
  action: "☐",
  follow_up: "↩",
  idea: "💡",
  decision: "✔",
  question: "?",
  event: "📅",
  reference: "🔖",
};

export function ProjectChip({ p, onClick }: { p?: Project; onClick?: () => void }) {
  if (!p) return null;
  return (
    <button className="chip" style={{ borderColor: p.color, color: p.color }} onClick={onClick} type="button">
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
          {item.status === "done" ? "✓" : ""}
        </button>
      ) : (
        <span className="type-icon" title={TYPE_LABEL[item.type]}>
          {TYPE_ICON[item.type]}
        </span>
      )}
      <div className="item-body">
        <div className="item-text" onClick={onOpenNote}>
          {item.text}
        </div>
        <div className="item-meta">
          {item.type !== "action" && <span className="tag">{TYPE_LABEL[item.type]}</span>}
          {item.priority === "high" && <span className="tag high">High</span>}
          {due && <span className={due.cls}>{due.label}</span>}
          {item.person && <span className="person">@{item.person}</span>}
          <ProjectChip p={project} onClick={onOpenProject} />
        </div>
      </div>
      {onDismiss && item.status === "open" && (
        <button className="icon-btn" onClick={onDismiss} title="Dismiss" type="button">
          ×
        </button>
      )}
    </div>
  );
}
