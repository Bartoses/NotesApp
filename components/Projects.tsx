"use client";
import { useState } from "react";
import { db, uid } from "@/lib/db";
import type { Area, Item, Note, Project } from "@/lib/types";
import { Icon } from "./icons";
import { byImportance, isTask } from "@/lib/focus";
import { NoteRow } from "./Notes";
import { Paged } from "./Paged";
import { ItemRow } from "./ui";

const COLORS = ["#2f7d64", "#3b7ea6", "#c08a2d", "#b4553a", "#7a6bb0", "#5f8f3e", "#b05c86", "#4d6f8f"];

export function Projects({
  projects,
  items,
  notes,
  selected,
  onSelect,
  onToggle,
  onOpenItem,
  onOpenNote,
  onExport,
  reload,
}: {
  projects: Project[];
  items: Item[];
  notes: Note[];
  selected: string | null;
  onSelect: (id: string | null) => void;
  onToggle: (i: Item) => void;
  onOpenItem: (i: Item) => void;
  onOpenNote: (id: string) => void;
  onExport: () => void;
  reload: () => void;
}) {
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState("");
  const [area, setArea] = useState<Area>("personal");

  async function add() {
    if (!name.trim()) return;
    const p: Project = { id: uid(), name: name.trim(), area, color: COLORS[projects.length % COLORS.length], isNew: false, createdAt: Date.now() };
    await (await db()).put("projects", p);
    setName("");
    setAdding(false);
    reload();
  }

  const proj = selected ? projects.find((p) => p.id === selected) : null;
  if (proj) return <ProjectDetail p={proj} projects={projects} items={items} notes={notes} onBack={() => onSelect(null)} onToggle={onToggle} onOpenItem={onOpenItem} onOpenNote={onOpenNote} onExport={onExport} reload={reload} />;

  const groups: [string, Project[]][] = [
    ["Personal", projects.filter((p) => p.area === "personal")],
    ["Work", projects.filter((p) => p.area === "work")],
  ];
  return (
    <div className="view">
      {projects.length === 0 && <p className="empty">SB creates projects automatically as it reads your notes. You can also add your own.</p>}
      {groups.map(([label, list]) =>
        list.length ? (
          <section key={label}>
            <h2>{label}</h2>
            <Paged list={list} label={`${label.toLowerCase()} projects`}>
            {(p) => {
              const open = items.filter((i) => i.projectId === p.id && i.status === "open" && isTask(i));
              return (
                <button key={p.id} className="project-row" onClick={() => onSelect(p.id)} type="button">
                  <span className="dot" style={{ background: p.color }} />
                  <div className="grow">
                    <strong>{p.name}</strong> {p.isNew && <span className="tag new">New</span>}
                  </div>
                  <span className="count">{open.length}</span>
                </button>
              );
            }}
            </Paged>
          </section>
        ) : null,
      )}
      <button className="link" onClick={() => setAdding(!adding)} type="button">
        {adding ? "Cancel" : "Add a project"}
      </button>
      {adding && (
        <div className="card form">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Project name" autoFocus />
          <select value={area} onChange={(e) => setArea(e.target.value as Area)}>
            <option value="personal">Personal</option>
            <option value="work">Work</option>
          </select>
          <button className="primary" onClick={add} type="button">
            Create
          </button>
        </div>
      )}
    </div>
  );
}

function ProjectDetail({
  p,
  projects,
  items,
  notes,
  onBack,
  onToggle,
  onOpenItem,
  onOpenNote,
  onExport,
  reload,
}: {
  p: Project;
  projects: Project[];
  items: Item[];
  notes: Note[];
  onBack: () => void;
  onToggle: (i: Item) => void;
  onOpenItem: (i: Item) => void;
  onOpenNote: (id: string) => void;
  onExport: () => void;
  reload: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(p.name);
  const [desc, setDesc] = useState(p.description ?? "");
  const [area, setArea] = useState<Area>(p.area);
  const [mergeInto, setMergeInto] = useState("");
  const [tab, setTab] = useState<"todo" | "ideas" | "notes" | "done">("todo");

  const mine = items.filter((i) => i.projectId === p.id);
  const open = mine.filter((i) => i.status === "open");
  const pnotes = notes.filter((n) => n.projects.includes(p.id));

  const lists = {
    todo: open.filter(isTask).sort(byImportance),
    ideas: open.filter((i) => !isTask(i)).sort((a, b) => b.createdAt - a.createdAt),
    done: mine.filter((i) => i.status === "done").sort((a, b) => b.createdAt - a.createdAt),
  };
  const tabs = ([["todo", "To-dos", lists.todo.length], ["ideas", "Ideas", lists.ideas.length], ["notes", "Notes", pnotes.length], ["done", "Done", lists.done.length]] as const).filter((t) => t[2]);
  const shown = tabs.some((t) => t[0] === tab) ? tab : (tabs[0]?.[0] ?? "todo");

  async function save() {
    const d = await db();
    await d.put("projects", { ...p, name: name.trim() || p.name, description: desc, area, isNew: false });
    setEditing(false);
    reload();
  }
  async function keep() {
    await (await db()).put("projects", { ...p, isNew: false });
    reload();
  }
  async function merge() {
    if (!mergeInto) return;
    const d = await db();
    const tx = d.transaction(["items", "notes", "projects"], "readwrite");
    for (const i of mine) await tx.objectStore("items").put({ ...i, projectId: mergeInto });
    for (const n of pnotes) await tx.objectStore("notes").put({ ...n, projects: [...new Set(n.projects.map((x) => (x === p.id ? mergeInto : x)))] });
    await tx.objectStore("projects").delete(p.id);
    await tx.done;
    onBack();
    reload();
  }
  async function remove() {
    if (!confirm(`Delete project "${p.name}"? Its items stay, without a project.`)) return;
    const d = await db();
    const tx = d.transaction(["items", "notes", "projects"], "readwrite");
    for (const i of mine) await tx.objectStore("items").put({ ...i, projectId: undefined });
    for (const n of pnotes) await tx.objectStore("notes").put({ ...n, projects: n.projects.filter((x) => x !== p.id) });
    await tx.objectStore("projects").delete(p.id);
    await tx.done;
    onBack();
    reload();
  }

  return (
    <div className="view">
      <button className="link" onClick={onBack} type="button">
        <Icon name="back" size={18} /> Back
      </button>
      <div className="row-between">
        <h1>
          <i className="dot" style={{ background: p.color }} /> {p.name}
        </h1>
        <button onClick={() => setEditing(!editing)} type="button">
          Edit
        </button>
      </div>
      {p.description && !editing && <p className="muted">{p.description}</p>}
      {p.isNew && !editing && (
        <div className="card banner">
          SB created this project from your notes.{" "}
          <button className="primary small" onClick={keep} type="button">
            Keep it
          </button>{" "}
          <button className="small" onClick={() => setEditing(true)} type="button">
            Rename / merge
          </button>
        </div>
      )}
      {editing && (
        <div className="card form">
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Name" />
          <input value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Description (helps SB file notes here)" />
          <select value={area} onChange={(e) => setArea(e.target.value as Area)}>
            <option value="personal">Personal</option>
            <option value="work">Work</option>
          </select>
          <button className="primary" onClick={save} type="button">
            Save
          </button>
          <div className="row">
            <select value={mergeInto} onChange={(e) => setMergeInto(e.target.value)}>
              <option value="">Merge into…</option>
              {projects
                .filter((x) => x.id !== p.id)
                .map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
            </select>
            <button onClick={merge} disabled={!mergeInto} type="button">
              Merge
            </button>
          </div>
          <button className="danger" onClick={remove} type="button">
            Delete project
          </button>
        </div>
      )}
      <div className="chips">
        {tabs.map(([id, label, n]) => (
          <button key={id} className="pill" aria-pressed={shown === id} onClick={() => setTab(id)} type="button">
            {label} <b>{n}</b>
          </button>
        ))}
      </div>
      {tabs.length === 0 && <p className="empty">Nothing here yet.</p>}
      {shown === "notes" ? (
        <div className="notes">
          <Paged key="notes" list={pnotes} size={8} label="notes">
            {(n) => <NoteRow key={n.id} note={n} onOpen={() => onOpenNote(n.id)} />}
          </Paged>
        </div>
      ) : (
        <Paged key={shown} list={lists[shown]} size={7} label="to-dos">
          {(i) => <ItemRow key={i.id} item={i} onToggle={() => onToggle(i)} onOpen={() => onOpenItem(i)} />}
        </Paged>
      )}
      {tabs.length > 0 && (
        <button className="link" onClick={onExport} type="button">
          Copy for AI
        </button>
      )}
    </div>
  );
}
