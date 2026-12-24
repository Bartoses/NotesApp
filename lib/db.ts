"use client";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { About, Head } from "./about";
import type { Item, Note, Project, Suggestion } from "./types";
import type { Slot } from "./week";

interface SBSchema extends DBSchema {
  notes: { key: string; value: Note; indexes: { byStatus: string; byUpdated: number } };
  items: { key: string; value: Item; indexes: { byNote: string; byStatus: string } };
  projects: { key: string; value: Project };
  suggestions: { key: string; value: Suggestion; indexes: { byStatus: string } };
  about: { key: string; value: About };
  heads: { key: string; value: Head };
  slots: { key: string; value: Slot };
  kv: { key: string; value: unknown };
  sync: { key: string; value: { key: string; seq: number; json: string | null } };
}

let dbp: Promise<IDBPDatabase<SBSchema>> | null = null;

export function db() {
  if (!dbp) {
    dbp = openDB<SBSchema>("sean-brain", 4, {
      upgrade(d, oldVersion, _new, tx) {
        d.createObjectStore("slots", { keyPath: "id" });
        if (oldVersion < 3) {
          d.createObjectStore("about", { keyPath: "id" });
          d.createObjectStore("heads", { keyPath: "id" });
        }
        if (oldVersion >= 1) tx.objectStore("kv").put(0, "syncCursor"); // fetch what an older version of SB passed over
        if (oldVersion < 2) d.createObjectStore("sync", { keyPath: "key" });
        if (oldVersion >= 1) return;
        const notes = d.createObjectStore("notes", { keyPath: "id" });
        notes.createIndex("byStatus", "status");
        notes.createIndex("byUpdated", "updatedAt");
        const items = d.createObjectStore("items", { keyPath: "id" });
        items.createIndex("byNote", "noteId");
        items.createIndex("byStatus", "status");
        d.createObjectStore("projects", { keyPath: "id" });
        const s = d.createObjectStore("suggestions", { keyPath: "id" });
        s.createIndex("byStatus", "status");
        d.createObjectStore("kv");
      },
      blocking(_c, _b, e) {
        (e.target as IDBDatabase).close(); // let a newer version in another tab upgrade
        dbp = null;
      },
    });
  }
  return dbp;
}

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export async function kvGet<T>(key: string): Promise<T | undefined> {
  return (await (await db()).get("kv", key)) as T | undefined;
}
export async function kvSet(key: string, value: unknown) {
  await (await db()).put("kv", value, key);
}

/** A stable random id for this device. */
export async function deviceId(): Promise<string> {
  let id = await kvGet<string>("deviceId");
  if (!id) await kvSet("deviceId", (id = uid()));
  return id;
}

export async function exportAll() {
  const d = await db();
  return {
    version: 1,
    exportedAt: new Date().toISOString(),
    notes: await d.getAll("notes"),
    items: await d.getAll("items"),
    projects: await d.getAll("projects"),
    suggestions: await d.getAll("suggestions"),
    about: await d.getAll("about"),
  };
}

type Backup = Omit<Awaited<ReturnType<typeof exportAll>>, "version" | "exportedAt">;

/** Reads a backup file. Throws a message for the user if it isn't one. */
export function readBackup(text: string): Backup {
  let data: Record<string, unknown> | null = null;
  try {
    data = JSON.parse(text);
  } catch {
    /* not JSON */
  }
  if (!data || !Array.isArray(data.notes)) throw new Error("That isn't an SB backup file. Nothing was changed.");
  const list = <T>(name: string, words: string[]): T[] => {
    const rows = data![name] ?? [];
    const good = Array.isArray(rows) && rows.every((r) => r && ["id", ...words].every((k) => typeof r[k] === "string"));
    if (!good) throw new Error("That backup file is damaged. Nothing was changed.");
    return rows;
  };
  const notes = list<Note>("notes", ["title", "body"]);
  if (!notes.every((n) => typeof n.createdAt === "number" && Array.isArray(n.projects))) throw new Error("That backup file is damaged. Nothing was changed.");
  return { notes, items: list("items", ["noteId", "text"]), projects: list("projects", ["name"]), suggestions: list("suggestions", ["noteId", "title"]), about: list("about", ["text"]) };
}

/** Puts back what's missing or older here. Anything newer on this device stays. Returns how many notes came back. */
export async function importAll(data: Backup): Promise<number> {
  const device = await deviceId();
  const tx = (await db()).transaction(["notes", "items", "projects", "suggestions", "about"], "readwrite");
  const [notes, items, projects, suggestions, about] = [tx.objectStore("notes"), tx.objectStore("items"), tx.objectStore("projects"), tx.objectStore("suggestions"), tx.objectStore("about")];
  const back = new Set<string>();
  const kept = new Set<string>();
  for (const n of data.notes) {
    const here = await notes.get(n.id);
    if (here && (here.updatedAt ?? 0) >= (n.updatedAt ?? 0)) kept.add(n.id);
    else {
      back.add(n.id);
      await notes.put(n.status === "processed" ? n : { ...n, status: "pending", device });
    }
  }
  // To-dos follow their note: next to a newer note, one that's missing was replaced by it.
  for (const i of data.items) if (!kept.has(i.noteId) && !(await items.get(i.id))) await items.put(i);
  for (const s of data.suggestions) if (!kept.has(s.noteId) && !(await suggestions.get(s.id))) await suggestions.put(s);
  for (const p of data.projects) if (!(await projects.get(p.id))) await projects.put(p);
  for (const a of data.about) if (((await about.get(a.id))?.updatedAt ?? 0) < (a.updatedAt ?? 0)) await about.put(a);
  await tx.done;
  return back.size;
}
