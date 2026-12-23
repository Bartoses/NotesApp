"use client";
// Client-side orchestration: save notes locally first, then organize them
// with the AI whenever we're online. Works offline; the queue drains later.
import { db, deviceId, kvGet, kvSet, uid } from "./db";
import type { ProcessedNote } from "./schema";
import { feedContext, type GoogleFeed } from "./google";
import { scrubSecrets } from "./secrets";
import type { Area, Item, Note, Project, Suggestion } from "./types";

const COLORS = ["#2f7d64", "#3b7ea6", "#c08a2d", "#b4553a", "#7a6bb0", "#5f8f3e", "#b05c86", "#4d6f8f"];

export const todayISO = (d = new Date()) => {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export async function passcode(): Promise<string> {
  return (await kvGet<string>("passcode")) ?? "";
}

export async function createNote(raw: string, source: Note["source"], createdAt?: number, title?: string, theme?: { projects: string[]; area?: Area; pinned?: Note["pinned"] }) {
  const { text, removed } = scrubSecrets(raw);
  const now = Date.now();
  const note: Note = {
    id: uid(),
    title: title || text.trim().split("\n")[0].slice(0, 60) || "Untitled",
    body: text,
    createdAt: createdAt ?? now,
    updatedAt: now,
    source,
    status: "pending",
    projects: theme?.projects ?? [],
    area: theme?.area,
    pinned: theme?.pinned,
    tags: [],
    secretsRemoved: removed.length,
    device: await deviceId(),
  };
  await (await db()).put("notes", note);
  return { note, removed };
}

export async function updateNoteBody(id: string, raw: string) {
  const d = await db();
  const note = await d.get("notes", id);
  if (!note) return;
  const { text, removed } = scrubSecrets(raw);
  note.body = text;
  note.secretsRemoved += removed.length;
  note.updatedAt = Date.now();
  await requeue(note);
  return removed;
}

/** Queue a note to be organized (again) by this device. */
export async function requeue(note: Note) {
  await (await db()).put("notes", { ...note, status: "pending", attempts: 0, error: undefined, device: await deviceId() });
}

export async function deleteNote(id: string) {
  const d = await db();
  const tx = d.transaction(["notes", "items", "suggestions"], "readwrite");
  await tx.objectStore("notes").delete(id);
  for (const it of await tx.objectStore("items").index("byNote").getAll(id)) await tx.objectStore("items").delete(it.id);
  for (const s of await tx.objectStore("suggestions").getAll()) if (s.noteId === id) await tx.objectStore("suggestions").delete(s.id);
  await tx.done;
}

export async function knownPeople(): Promise<string[]> {
  const items = await (await db()).getAll("items");
  return [...new Set(items.map((i) => i.person).filter((p): p is string => !!p))].sort();
}

let running = false;
export const MAX_ATTEMPTS = 3;

/** Process every pending note. Safe to call often (online event, after save, on load). */
export async function drainQueue(onChange?: () => void): Promise<{ processed: number; error?: string }> {
  // Only one open tab may organize at a time.
  if (typeof navigator === "undefined" || !navigator.locks) return drain(onChange);
  return navigator.locks.request("sb-drain", { ifAvailable: true }, (lock) => (lock ? drain(onChange) : { processed: 0 }));
}

async function drain(onChange?: () => void): Promise<{ processed: number; error?: string }> {
  if (running) return { processed: 0 };
  if (typeof navigator !== "undefined" && !navigator.onLine) return { processed: 0 };
  const code = await passcode();
  if (!code) return { processed: 0, error: "Add your passcode in Settings to turn on AI organizing." };
  running = true;
  let processed = 0;
  let lastError: string | undefined;
  try {
    const d = await db();
    const me = await deviceId();
    // "processing" here means the app was closed mid-way last time.
    const pending = (await d.getAll("notes")).filter(
      (n) => n.status !== "processed" && (n.attempts ?? 0) < MAX_ATTEMPTS && (!n.device || n.device === me),
    );
    pending.sort((a, b) => a.createdAt - b.createdAt);
    for (const note of pending) {
      note.status = "processing";
      await d.put("notes", note);
      onChange?.();
      try {
        const projects = await d.getAll("projects");
        const res = await fetch("/api/process", {
          method: "POST",
          headers: { "content-type": "application/json", "x-sb-passcode": code },
          body: JSON.stringify({
            text: note.body,
            today: todayISO(),
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            projects: projects.map((p) => ({ name: p.name, area: p.area, description: p.description })),
            people: await knownPeople(),
            chosen: note.pinned && {
              projects: projects.filter((p) => note.pinned!.projects.includes(p.id)).map((p) => p.name),
              area: note.pinned.area,
            },
          }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error ?? `HTTP ${res.status}`);
        if (await applyProcessed(note.id, data as ProcessedNote, note.body)) processed++;
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        const fresh = await d.get("notes", note.id);
        if (fresh) {
          const setup = /passcode|API key|not set/i.test(lastError) || e instanceof TypeError; // TypeError: network dropped
          fresh.status = setup ? "pending" : "error";
          fresh.error = lastError;
          if (!setup) fresh.attempts = (fresh.attempts ?? 0) + 1;
          await d.put("notes", fresh);
        }
        if (/passcode|API key|not set/i.test(lastError)) break; // config problem: stop
      }
      onChange?.();
    }
  } finally {
    running = false;
  }
  return { processed, error: lastError };
}

async function applyProcessed(noteId: string, p: ProcessedNote, sentBody: string): Promise<boolean> {
  const d = await db();
  const tx = d.transaction(["notes", "items", "projects", "suggestions"], "readwrite");
  const note = await tx.objectStore("notes").get(noteId);
  if (!note) return false;
  if (note.body !== sentBody) return false; // edited meanwhile: the new text is still queued

  // Resolve projects: match by case-insensitive name, else create (flagged new).
  const all = await tx.objectStore("projects").getAll();
  const byName = new Map(all.map((x) => [x.name.toLowerCase(), x]));
  const projectIds: string[] = [];
  for (const pr of p.projects) {
    let proj = byName.get(pr.name.toLowerCase());
    if (!proj) {
      proj = {
        id: uid(),
        name: pr.name,
        area: pr.area,
        description: pr.description,
        color: COLORS[(all.length + projectIds.length) % COLORS.length],
        isNew: true,
        createdAt: Date.now(),
      } satisfies Project;
      await tx.objectStore("projects").put(proj);
      byName.set(proj.name.toLowerCase(), proj);
      all.push(proj);
    }
    projectIds.push(proj.id);
  }

  // Whatever the user picked by hand always stays, and comes first.
  const picked = (note.pinned?.projects ?? []).filter((id) => all.some((x) => x.id === id));
  projectIds.splice(0, projectIds.length, ...new Set([...picked, ...projectIds]));

  // Replace this note's previous open AI items (re-processing after an edit), keep done ones.
  const old = await tx.objectStore("items").index("byNote").getAll(noteId);
  const doneTexts = new Set(old.filter((i) => i.status !== "open").map((i) => i.text.toLowerCase()));
  for (const it of old) if (it.status === "open") await tx.objectStore("items").delete(it.id);
  for (const it of p.items) {
    if (doneTexts.has(it.text.toLowerCase())) continue;
    const item: Item = {
      id: uid(),
      noteId,
      type: it.type,
      text: it.text,
      projectId: it.project ? byName.get(it.project.toLowerCase())?.id : projectIds[0],
      person: it.person ?? undefined,
      due: it.due,
      priority: it.priority,
      status: "open",
      sourceQuote: it.sourceQuote,
      createdAt: Date.now(),
    };
    await tx.objectStore("items").put(item);
  }

  const oldSugs = (await tx.objectStore("suggestions").getAll()).filter((s) => s.noteId === noteId && s.status === "pending");
  for (const s of oldSugs) await tx.objectStore("suggestions").delete(s.id);
  for (const s of p.suggestions) {
    const sug: Suggestion = { id: uid(), noteId, ...s, status: "pending", createdAt: Date.now() };
    await tx.objectStore("suggestions").put(sug);
  }

  note.title = p.title || note.title;
  note.summary = p.summary;
  note.area = note.pinned?.area ?? p.area;
  note.tags = p.tags;
  note.projects = projectIds;
  note.status = "processed";
  note.error = undefined;
  note.attempts = 0;
  await tx.objectStore("notes").put(note);
  await tx.done;
  return true;
}

/** Compact text snapshot of the brain for the Ask view. */
export async function brainContext(): Promise<string> {
  const d = await db();
  const [projects, items, notes] = await Promise.all([d.getAll("projects"), d.getAll("items"), d.getAll("notes")]);
  const pname = new Map(projects.map((p) => [p.id, p.name]));
  const open = items.filter((i) => i.status === "open");
  const lines: string[] = [];
  lines.push("## Projects");
  for (const p of projects) lines.push(`- ${p.name} [${p.area}]${p.description ? `: ${p.description}` : ""}`);
  lines.push("\n## Open items");
  for (const i of open)
    lines.push(
      `- (${i.type}, ${i.priority}${i.due ? `, due ${i.due}` : ""}) ${i.text}${i.person ? ` [person: ${i.person}]` : ""}${
        i.projectId ? ` [project: ${pname.get(i.projectId)}]` : ""
      }`,
    );
  lines.push("\n## Notes (newest first)");
  const sorted = [...notes].sort((a, b) => b.createdAt - a.createdAt).slice(0, 150);
  for (const n of sorted) {
    const date = new Date(n.createdAt).toISOString().slice(0, 10);
    const body = n.body.length > 1500 ? n.body.slice(0, 1500) + "…" : n.body;
    lines.push(`### ${n.title} (${date})${n.summary ? `\nSummary: ${n.summary}` : ""}\n${body}`);
  }
  const feed = await kvGet<GoogleFeed>("googleFeed");
  if (feed?.accounts.length) lines.push(`\n## Google (as of ${new Date(feed.at).toLocaleString()})\n${feedContext(feed)}`);
  return lines.join("\n");
}

/** Fetches schedule and inbox, keeping the last copy on the device for offline use. */
export async function refreshGoogle(maxAgeMs: number): Promise<GoogleFeed | null> {
  const old = (await kvGet<GoogleFeed>("googleFeed")) ?? null;
  const code = await passcode();
  if (!code || !navigator.onLine || (old && Date.now() - old.at < maxAgeMs)) return old;
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);
  try {
    const res = await fetch(`/api/google/feed?from=${midnight.getTime()}`, { headers: { "x-sb-passcode": code } });
    if (!res.ok) return old;
    const feed = (await res.json()) as GoogleFeed;
    await kvSet("googleFeed", feed);
    return feed;
  } catch {
    return old;
  }
}
