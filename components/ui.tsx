"use client";
import type { Item, Priority, Project } from "@/lib/types";
import { isTask } from "@/lib/focus";
import { timeOf, type GoogleEvent } from "@/lib/google";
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

export const PRIORITY_LABEL: Record<Priority, string> = { highest: "Highest", high: "High", medium: "Medium", low: "Low" };

const TYPE_ICON: Partial<Record<Item["type"], IconName>> = { idea: "bulb", decision: "check", reference: "bookmark" };

/** One thing in the calendar; tapping opens it there. */
/** An optional answer after turning something down. Ignoring it is fine. */
export function WhyNot<K extends string>({ about, options, onPick }: { about: string; options: Record<K, string>; onPick: (k: K) => void }) {
  return (
    <div className="why-not" role="group" aria-label={`Why not: ${about}`}>
      <span>Why not “{about}”?</span>
      {(Object.entries(options) as [K, string][]).map(([k, label]) => (
        <button key={k} onClick={() => onPick(k)} type="button">
          {label}
        </button>
      ))}
    </div>
  );
}

export function EventRow({ e, now }: { e: GoogleEvent; now?: boolean }) {
  return (
    <a className={now ? "cal now" : "cal"} href={e.link} target="_blank" rel="noreferrer">
      <span>{now ? "Now" : timeOf(e)}</span>
      <b className="clip">{e.title}</b>
    </a>
  );
}

/** How far along a project is: a circle that fills as its to-dos get done. */
export function Progress({ p, items, size = 18 }: { p: Project; items: Item[]; size?: number }) {
  const mine = items.filter((i) => i.projectId === p.id && isTask(i) && i.status !== "dismissed" && !(i.status === "open" && i.someday));
  const done = mine.length ? Math.round((mine.filter((i) => i.status === "done").length / mine.length) * 100) : 0;
  return (
    <svg className="ring" width={size} height={size} viewBox="0 0 18 18" role="img" aria-label={`${done}% done`} style={{ color: p.color }}>
      <circle cx="9" cy="9" r="7.6" fill="none" stroke="currentColor" strokeWidth="1.8" />
      <circle cx="9" cy="9" r="2.6" fill="none" stroke="currentColor" strokeWidth="5.2" pathLength={100} strokeDasharray={`${done} 100`} transform="rotate(-90 9 9)" />
    </svg>
  );
}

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
  hidePriority,
  onToggle,
  onOpen,
  onOpenProject,
}: {
  item: Item;
  project?: Project; // leave out where the screen already says it
  hidePriority?: boolean;
  onToggle: () => void;
  onOpen: () => void;
  onOpenProject?: () => void;
}) {
  const due = fmtDue(item.due);
  const later = item.status === "open" && !item.someday ? fmtDue(item.later) : null;
  const back = later && (later.cls.includes("soon") || later.cls === "due") ? `Back ${later.label === "Tomorrow" ? "tomorrow" : later.label}` : "";
  const checkable = isTask(item);
  const prio = !hidePriority && checkable && item.status === "open" && (item.priority === "highest" || item.priority === "high");
  const person = item.person && !item.text.toLowerCase().includes(item.person.toLowerCase()) ? item.person : "";
  return (
    <div className={`item ${item.status !== "open" ? "done" : ""} prio-${item.priority}`}>
      {checkable ? (
        <button className="check" onClick={onToggle} aria-label={item.status === "open" ? "Mark done" : "Reopen"} type="button">
          {item.status === "done" && <Icon name="check" size={15} />}
        </button>
      ) : (
        <span className="type-icon" role="img" aria-label={TYPE_LABEL[item.type]} title={TYPE_LABEL[item.type]}>
          <Icon name={TYPE_ICON[item.type] ?? "bookmark"} size={20} />
        </span>
      )}
      <div className="item-body">
        <button className="item-text" onClick={onOpen} type="button">
          {item.text}
        </button>
        {(prio || back || due || person || project) && (
          <div className="item-meta">
            {prio && <span className={`tag ${item.priority}`}>{PRIORITY_LABEL[item.priority]}</span>}
            {back ? <span>{back}</span> : due && <span className={due.cls}>{due.label}</span>}
            {person && <span>@{person}</span>}
            <ProjectChip p={project} onClick={onOpenProject} />
          </div>
        )}
      </div>
    </div>
  );
}
