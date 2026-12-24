"use client";
import { todayISO } from "@/lib/brain";
import { focusGroups, focusList } from "@/lib/focus";
import type { Item, Project } from "@/lib/types";
import { Icon } from "./icons";
import { Paged } from "./Paged";
import { ItemRow } from "./ui";

/** The whole Do now list, grouped by why each to-do is on it. */
export function Focus({ items, projects, onToggle, onOpenItem, onBack }: { items: Item[]; projects: Project[]; onToggle: (i: Item) => void; onOpenItem: (i: Item) => void; onBack: () => void }) {
  const today = todayISO();
  const groups = focusGroups(focusList(items, today), today);
  return (
    <div className="view focus">
      <button className="link" onClick={onBack} type="button">
        <Icon name="back" size={18} /> Back
      </button>
      <h1>Do now</h1>
      {!groups.length && <p className="empty">Nothing to do right now.</p>}
      {groups.map((g) => (
        <section key={g.title}>
          <h2>
            {g.title} <span className="muted">{g.items.length}</span>
          </h2>
          <Paged list={g.items} size={4} label={`to-dos in ${g.title}`}>
            {(i) => <ItemRow key={i.id} item={i} hidePriority={/priority/.test(g.title)} project={projects.find((p) => p.id === i.projectId)} onToggle={() => onToggle(i)} onOpen={() => onOpenItem(i)} />}
          </Paged>
        </section>
      ))}
    </div>
  );
}
