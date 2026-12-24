"use client";
import type { Item, Project } from "@/lib/types";
import { Icon } from "./icons";
import { byImportance } from "@/lib/focus";
import { Paged } from "./Paged";
import { ItemRow } from "./ui";

export function People({
  items,
  projects,
  selected,
  onSelect,
  onToggle,
  onOpenItem,
}: {
  items: Item[];
  projects: Project[];
  selected: string | null;
  onSelect: (p: string | null) => void;
  onToggle: (i: Item) => void;
  onOpenItem: (i: Item) => void;
}) {
  const pmap = new Map(projects.map((p) => [p.id, p]));
  const people = new Map<string, Item[]>();
  for (const i of items) if (i.person) people.set(i.person, [...(people.get(i.person) ?? []), i]);

  if (selected) {
    const list = (people.get(selected) ?? []).filter((i) => i.status === "open").sort(byImportance);
    return (
      <div className="view">
        <button className="link" onClick={() => onSelect(null)} type="button">
          <Icon name="back" size={18} /> Back
        </button>
        <h1>{selected}</h1>
        {list.length === 0 && <p className="empty">Nothing open with {selected}.</p>}
        <Paged list={list} label="to-dos">
          {(i) => <ItemRow key={i.id} item={{ ...i, person: undefined }} project={i.projectId ? pmap.get(i.projectId) : undefined} onToggle={() => onToggle(i)} onOpen={() => onOpenItem(i)} />}
        </Paged>
      </div>
    );
  }
  const sorted = [...people.entries()].sort((a, b) => b[1].filter((i) => i.status === "open").length - a[1].filter((i) => i.status === "open").length);
  return (
    <div className="view">
      {sorted.length === 0 && <p className="empty">People mentioned in your notes show up here with everything you owe them or are waiting on.</p>}
      <Paged list={sorted} size={8} label="people">
        {([name, list]) => (
        <button key={name} className="project-row" onClick={() => onSelect(name)} type="button">
          <span className="avatar">{name[0]?.toUpperCase()}</span>
          <div className="grow">
            <strong>{name}</strong>
          </div>
          <span className="count">{list.filter((i) => i.status === "open").length}</span>
        </button>
        )}
      </Paged>
    </div>
  );
}
