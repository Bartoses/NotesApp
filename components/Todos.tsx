"use client";
import { useState } from "react";
import { byImportance, inSomeday, onList } from "@/lib/focus";
import { PRIORITIES, type Item, type Priority, type Project } from "@/lib/types";
import { Paged } from "./Paged";
import { ItemRow, PRIORITY_LABEL } from "./ui";

/** Every open to-do, one priority at a time. */
export function Todos({ items, projects, onToggle, onOpenItem, onSort, onExport, onUpcoming, onSomeday }: { onUpcoming: () => void; onSomeday: () => void; items: Item[]; projects: Project[]; onToggle: (i: Item) => void; onOpenItem: (i: Item) => void; onSort: (p: Priority) => void; onExport: (p: Priority) => void }) {
  const open = items.filter((i) => onList(i)).sort(byImportance);
  const [picked, setPicked] = useState<Priority | null>(null);
  const level = picked ?? PRIORITIES.find((p) => open.some((i) => i.priority === p)) ?? "high";
  const list = open.filter((i) => i.priority === level);
  return (
    <div className="view">
      <Levels value={level} onPick={setPicked} count={(p) => open.filter((i) => i.priority === p).length} />
      {list.length === 0 && <p className="empty">Nothing here. Tap any to-do to change its priority.</p>}
      <Paged key={level} list={list} size={7} label="to-dos">
        {(i) => <ItemRow key={i.id} item={i} project={projects.find((p) => p.id === i.projectId)} hidePriority onToggle={() => onToggle(i)} onOpen={() => onOpenItem(i)} />}
      </Paged>
      {list.length > 2 && (
        <button className="big" onClick={() => onSort(level)} type="button">
          Sort these one by one
        </button>
      )}
      <div className="chips">
        <button className="pill place" onClick={onUpcoming} type="button">
          Upcoming
        </button>
        <button className="pill place" onClick={onSomeday} type="button">
          Someday <b>{items.filter(inSomeday).length || ""}</b>
        </button>
        {list.length > 0 && (
          <button className="pill" onClick={() => onExport(level)} type="button">
            Copy for AI
          </button>
        )}
      </div>
    </div>
  );
}

export function Levels({ value, onPick, count }: { value?: Priority; onPick: (p: Priority) => void; count?: (p: Priority) => number }) {
  return (
    <div className="seg levels" role="group" aria-label="Priority">
      {PRIORITIES.map((p) => (
        <button key={p} className={`prio-${p}`} aria-pressed={value === p} aria-label={PRIORITY_LABEL[p]} onClick={() => onPick(p)} type="button">
          {PRIORITY_LABEL[p]}
          {count && <span className="muted">{count(p)}</span>}
        </button>
      ))}
    </div>
  );
}
