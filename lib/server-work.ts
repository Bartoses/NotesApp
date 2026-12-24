import { randomBytes } from "node:crypto";
import { exportText, type Pick } from "./export";
import { decrypt } from "./server-crypto";
import { query, same, sign } from "./server-db";
import type { Item, Note, Project } from "./types";

// A key for one work assistant. It can read work to-dos and notes, and nothing else.
const hash = (key: string) => sign("work-read", key).toString("hex");

/** Makes a new key and retires the old one. The key is only ever shown once. */
export async function createWorkKey(): Promise<string> {
  const key = `sbw_${randomBytes(32).toString("base64url")}`;
  await query("insert into sb.work_key (key_hash) values ($1) on conflict (only_row) do update set key_hash = excluded.key_hash, last_used = null", [hash(key)]);
  return key;
}
export const deleteWorkKey = () => query("delete from sb.work_key");
export async function workKey(): Promise<{ active: boolean; lastUsed: string | null }> {
  const [k] = await query<{ last_used: Date | null }>("select last_used from sb.work_key");
  return { active: Boolean(k), lastUsed: k?.last_used ? new Date(k.last_used).toISOString() : null };
}
export async function checkWorkKey(key: string): Promise<boolean> {
  if (!key.startsWith("sbw_")) return false;
  const [k] = await query<{ key_hash: string }>("select key_hash from sb.work_key");
  return Boolean(k) && same(hash(key), k.key_hash);
}

async function load<T>(kind: string): Promise<T[]> {
  const rows = await query<{ key: string; payload: string }>("select key, payload from sb.records where key like $1 and not deleted", [`${kind}:%`]);
  return rows.map((r) => JSON.parse(decrypt(r.payload, r.key)) as T);
}

/** Work only, whatever is asked for, and nothing that came from an email. */
export async function readWork(ask: Omit<Pick, "area" | "project"> & { project?: string }): Promise<string> {
  const [notes, items, projects] = await Promise.all([load<Note>("notes"), load<Item>("items"), load<Project>("projects")]);
  const emails = new Set(notes.filter((n) => n.source === "email").map((n) => n.id));
  const own = items.filter((i) => !emails.has(i.noteId));
  const work = projects.filter((p) => p.area === "work");
  let project: string | null = null;
  if (ask.project) {
    const want = ask.project.trim().toLowerCase();
    const hit = work.find((p) => p.name.toLowerCase() === want) ?? work.find((p) => p.name.toLowerCase().includes(want));
    if (!hit) return `No work project matches. Work projects: ${work.map((p) => p.name).join(", ") || "none"}.`;
    project = hit.id;
  }
  await query("update sb.work_key set last_used = now()");
  return exportText({ notes, items: own, projects }, { level: ask.level, days: ask.days, text: ask.text, area: "work", project }).text;
}
