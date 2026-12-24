"use client";
import { openDB, type DBSchema, type IDBPDatabase } from "idb";
import type { About, Head } from "./about";
import type { Item, Note, Project, Suggestion } from "./types";

interface SBSchema extends DBSchema {
  notes: { key: string; value: Note; indexes: { byStatus: string; byUpdated: number } };
  items: { key: string; value: Item; indexes: { byNote: string; byStatus: string } };
  projects: { key: string; value: Project };
  suggestions: { key: string; value: Suggestion; indexes: { byStatus: string } };
  about: { key: string; value: About };
  heads: { key: string; value: Head };
  kv: { key: string; value: unknown };
  sync: { key: string; value: { key: string; seq: number; json: string | null } };
}

let dbp: Promise<IDBPDatabase<SBSchema>> | null = null;

export function db() {
  if (!dbp) {
    dbp = openDB<SBSchema>("sean-brain", 3, {
      upgrade(d, oldVersion, _new, tx) {
        d.createObjectStore("about", { keyPath: "id" });
        d.createObjectStore("heads", { keyPath: "id" });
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

export async function importAll(data: Awaited<ReturnType<typeof exportAll>>) {
  const d = await db();
  const tx = d.transaction(["notes", "items", "projects", "suggestions", "about"], "readwrite");
  for (const n of data.notes ?? []) await tx.objectStore("notes").put(n);
  for (const i of data.items ?? []) await tx.objectStore("items").put(i);
  for (const p of data.projects ?? []) await tx.objectStore("projects").put(p);
  for (const a of data.about ?? []) await tx.objectStore("about").put(a);
  for (const s of data.suggestions ?? []) await tx.objectStore("suggestions").put(s);
  await tx.done;
}
