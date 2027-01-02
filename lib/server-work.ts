import { randomBytes, randomUUID } from "node:crypto";
import { exportText, shortId, within, type Pick } from "./export";
import { scrubSecrets } from "./secrets";
import { load } from "./server-capture";
import { encrypt } from "./server-crypto";
import { query, same, sign } from "./server-db";
import { callSync } from "./server-sync";
import { PRIVATE_SOURCES, type Item, type Note, type Priority, type Project, type Suggestion, type TodoUpdate } from "./types";
import { apply, patchFor, realDay } from "./updates";

// A key for one work assistant. It reads work to-dos and notes and, if the user turns that on, adds and changes them. Never anything personal, and it never deletes.
const hash = (key: string) => sign("work-read", key).toString("hex");

/** Makes a new key and retires the old one. The key is only ever shown once. */
export async function createWorkKey(): Promise<string> {
  const key = `sbw_${randomBytes(32).toString("base64url")}`;
  await query("insert into sb.work_key (key_hash) values ($1) on conflict (only_row) do update set key_hash = excluded.key_hash, last_used = null", [hash(key)]);
  return key;
}
export const deleteWorkKey = () => query("delete from sb.work_key");
export async function workKey(): Promise<{ active: boolean; write: boolean; lastUsed: string | null }> {
  const [k] = await query<{ last_used: Date | null; can_write: boolean }>("select last_used, can_write from sb.work_key");
  return { active: Boolean(k), write: k?.can_write ?? false, lastUsed: k?.last_used ? new Date(k.last_used).toISOString() : null };
}
/** What this key may do, or null if it's no good. */
export async function checkWorkKey(key: string): Promise<{ write: boolean } | null> {
  if (!key.startsWith("sbw_")) return null;
  const [k] = await query<{ key_hash: string; can_write: boolean }>("select key_hash, can_write from sb.work_key");
  return k && same(hash(key), k.key_hash) ? { write: k.can_write } : null;
}

/** Turns "may add and change work to-dos" on or off. The key itself stays the same. */
export const setWorkWrite = (on: boolean) => query("update sb.work_key set can_write = $1", [on]);

/** What the work assistant may see: work only, and nothing that came from an email, a picture or Heads up. About me and Heads up themselves are never loaded here. */
async function visible(seqs?: Map<string, number>) {
  const [notes, items, projects] = await Promise.all([load<Note>("notes"), load<Item>("items", seqs), load<Project>("projects")]);
  const hidden = new Set(notes.filter((n) => PRIVATE_SOURCES.includes(n.source)).map((n) => n.id));
  const shown = notes.filter((n) => !hidden.has(n.id));
  const { itemIn } = within({ notes: shown, projects }, "work");
  return { notes: shown, items: items.filter((i) => !hidden.has(i.noteId) && itemIn(i)), projects, work: projects.filter((p) => p.area === "work") };
}
const named = (work: Project[], name: string) => {
  const want = name.trim().toLowerCase();
  return work.find((p) => p.name.toLowerCase() === want) ?? work.find((p) => p.name.toLowerCase().includes(want));
};
const noProject = (work: Project[]) => `No work project matches. Work projects: ${work.map((p) => p.name).join(", ") || "none"}.`;

export async function readWork(ask: Omit<Pick, "area" | "project"> & { project?: string }): Promise<string> {
  const { work, ...seen } = await visible();
  const project = ask.project ? named(work, ask.project) : null;
  if (project === undefined) return noProject(work);
  await query("update sb.work_key set last_used = now()");
  return exportText(seen, { level: ask.level, days: ask.days, text: ask.text, ids: ask.ids, area: "work", project: project?.id ?? null }).text;
}

// ---- Changes, only when the user turned them on ----
const PER_DAY = 100; // in case an assistant runs wild
export type Reply = { text: string; failed?: boolean };
const no = (text: string): Reply => ({ text, failed: true });

/** Counts one change. Checked again here, so turning it off stops a connection that is already open. */
const allowed = async () => {
  const day = new Date().toISOString().slice(0, 10);
  const [ok] = await query("update sb.work_key set used = case when day = $1 then used + 1 else 1 end, day = $1, last_used = now() where can_write and (day is distinct from $1 or used < $2) returning 1", [day, PER_DAY]);
  return Boolean(ok);
};
const LIMIT = no("SB isn't taking changes from here right now: they are turned off in SB's settings, or today's limit was reached.");
/** SB is a personal app, so keys and code stay out of it. */
const tidy = (s: string) => scrubSecrets(s.replace(/```[\s\S]*?(```|$)/g, "[code left out]")).text.trim();

async function save(records: [string, unknown][], seqs?: Map<string, number>): Promise<boolean> {
  const { accepted } = (await callSync({ p_changes: records.map(([key, v]) => ({ key, base: seqs?.get(key) ?? 0, deleted: false, payload: encrypt(JSON.stringify(v), key) })) })) as { accepted: unknown[] };
  return accepted.length === records.length;
}
const record = (item: Item, change: TodoUpdate["change"], date: string | null, patch: Partial<Item>): Suggestion => ({
  id: randomUUID(),
  noteId: "cursor", // no note said it
  kind: "todo_update",
  by: "cursor",
  title: item.text,
  details: "",
  status: "pending",
  createdAt: Date.now(),
  update: { itemId: item.id, change, date, patch },
});
const noteFrom = (title: string, body: string, project?: Project): Note => {
  const now = Date.now();
  return { id: randomUUID(), title, body, createdAt: now, updatedAt: now, source: "cursor", status: "processed", area: "work", projects: project ? [project.id] : [], tags: [], secretsRemoved: 0 };
};

export interface NewTodo {
  text: string;
  project?: string;
  person?: string;
  due?: string;
  priority?: Priority;
}
export async function addTodo(t: NewTodo): Promise<Reply> {
  const text = tidy(t.text);
  if (!text) return no("The to-do has no text.");
  if (t.due && !realDay(t.due)) return no("That due date doesn't exist.");
  const { items, work } = await visible();
  const project = t.project ? named(work, t.project) : undefined;
  if (t.project && !project) return no(`${noProject(work)} Leave the project out if none fits.`);
  const twin = items.find((i) => i.status === "open" && i.text.toLowerCase() === text.toLowerCase());
  if (twin) return { text: `Already on the list {id: ${shortId(twin)}}. Nothing was added.` };
  if (!(await allowed())) return LIMIT;
  const note = noteFrom(text.slice(0, 80), text, project);
  const item: Item = { id: randomUUID(), noteId: note.id, type: t.person ? "follow_up" : "action", text, projectId: project?.id, person: t.person && tidy(t.person), due: t.due ?? null, priority: t.priority ?? "medium", status: "open", createdAt: note.createdAt };
  // Undo puts "before" back, which drops it from the list.
  const s = record(item, "added", null, { status: "open" });
  await save([[`notes:${note.id}`, note], [`items:${item.id}`, item], [`suggestions:${s.id}`, { ...s, status: "approved", update: { ...s.update!, before: { status: "dismissed" } } }]]);
  return { text: `Added to SB {id: ${shortId(item)}}${project ? ` in ${project.name}` : ""}.` };
}

export interface TodoChange {
  id: string;
  done?: boolean;
  due?: string;
  put_off_until?: string;
  priority?: Priority;
}
export async function changeTodo(c: TodoChange): Promise<Reply> {
  if ((c.due && !realDay(c.due)) || (c.put_off_until && !realDay(c.put_off_until))) return no("That date doesn't exist.");
  const seqs = new Map<string, number>();
  const { items } = await visible(seqs);
  const hits = items.filter((i) => i.status === "open" && shortId(i) === c.id.trim());
  if (hits.length !== 1) return no("No open work to-do has that id. Read the to-dos again for current ids.");
  const wanted: { change: Exclude<TodoUpdate["change"], "same" | "added">; date: string | null }[] = [
    ...(c.due ? [{ change: "due" as const, date: c.due }] : []),
    ...(c.put_off_until ? [{ change: "put_off" as const, date: c.put_off_until }] : []),
    ...(c.priority ? [{ change: `${c.priority === "medium" ? "normal" : c.priority}_priority` as const, date: null }] : []),
    ...(c.done ? [{ change: "done" as const, date: null }] : []),
  ];
  let item = hits[0];
  const made: Suggestion[] = [];
  for (const w of wanted) {
    const patch = patchFor(item, w);
    if (!patch) continue;
    const r = apply(item, record(item, w.change, w.date, patch));
    item = r.item;
    made.push(r.suggestion);
  }
  if (!made.length) return { text: "Nothing to change: it already is that way." };
  if (!(await allowed())) return LIMIT;
  // The to-do first: if a device changed it this very moment, nothing is recorded as done.
  if (!(await save([[`items:${item.id}`, item]], seqs))) return no("That to-do was just changed in SB. Read it again before changing it.");
  await save(made.map((s) => [`suggestions:${s.id}`, s]));
  return { text: `Updated in SB: ${item.text}` };
}

export async function addNote(n: { title: string; text: string; project?: string }): Promise<Reply> {
  const [title, text] = [tidy(n.title), tidy(n.text)];
  if (!title || !text) return no("A title and text are needed.");
  const { work } = await visible();
  const project = n.project ? named(work, n.project) : undefined;
  if (n.project && !project) return no(`${noProject(work)} Leave the project out if none fits.`);
  if (!(await allowed())) return LIMIT;
  const note = noteFrom(title, text, project);
  await save([[`notes:${note.id}`, note]]);
  return { text: `Saved in SB as "${title}".` };
}
