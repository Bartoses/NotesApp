"use client";
// Client-side orchestration: save notes locally first, then organize them
// with the AI whenever we're online. Works offline; the queue drains later.
import { misfit, openSlots } from "./week";
import { aboutContext, type About, type Head } from "./about";
import { db, deviceId, kvGet, kvSet, uid } from "./db";
import { weatherContext, type Weather } from "./weather";
import type { ProcessedNote } from "./schema";
import { feedContext, type GoogleFeed } from "./google";
import type { Card, CardFeed } from "./cards";
import { planNote } from "./plan";
import { scrubSecrets } from "./secrets";
import { isTask } from "./focus";
import type { Area, Item, Note, Priority } from "./types";
import { apply, openList, revert, withPatch } from "./updates";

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
    title: (title && scrubSecrets(title).text) || text.trim().split("\n")[0].slice(0, 60) || "Untitled",
    body: text,
    createdAt: createdAt ?? now,
    updatedAt: createdAt ?? now, // an imported note was written then, so its "tomorrow" is long gone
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
  await requeue(id, { body: text, secretsRemoved: note.secretsRemoved + removed.length, updatedAt: Date.now() });
  return removed;
}

/** Gives every open to-do in a note one priority. Returns what to put back to undo it. */
export async function prioritizeNote(id: string, priority: Priority): Promise<Item[]> {
  const tx = (await db()).transaction(["notes", "items"], "readwrite");
  const note = await tx.objectStore("notes").get(id);
  if (!note) return [];
  const all = await tx.objectStore("items").index("byNote").getAll(id);
  const open = all.filter((i) => i.status === "open" && (i.type !== "reference" || isTask(i)));
  await tx.objectStore("notes").put({ ...note, pinned: { projects: [], ...note.pinned, priority } });
  for (const i of open) await tx.objectStore("items").put(withPatch(i, { priority }));
  if (!open.length && note.status === "processed") {
    // Nothing was pulled out, so the note itself becomes the to-do.
    const item: Item = { id: uid(), noteId: id, type: "action", text: note.title, projectId: note.projects[0], due: null, priority, wanted: true, edited: ["priority"], status: "open", sourceQuote: "", createdAt: Date.now() };
    await tx.objectStore("items").put(item);
    open.push({ ...item, status: "dismissed" });
  }
  await tx.done;
  return open;
}

/** Queue a note to be organized (again) by this device. */
export async function requeue(id: string, change: Partial<Note> = {}) {
  const device = await deviceId();
  await changeNote(id, (n) => ({ ...n, ...change, status: "pending", attempts: 0, outages: undefined, retryAt: undefined, error: undefined, device }));
}

/** Changes a note as it is right now, in one step. Does nothing if it's gone or `change` returns null. */
async function changeNote(id: string, change: (n: Note) => Note | null): Promise<Note | null> {
  const tx = (await db()).transaction("notes", "readwrite");
  const now = await tx.store.get(id);
  const next = now ? change(now) : null;
  if (next) await tx.store.put(next);
  await tx.done;
  return next;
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
const MAX_ATTEMPTS = 3;
const MAX_OUTAGES = 10; // about three days
const WAIT_MINUTES = [1, 5, 15, 60, 240, 720];

/** The AI is down or busy: nothing is wrong with the note, so try again later. */
class Outage extends Error {}

/** True while SB will organize the note by itself. Notes an older version gave up on get another go. */
export const willRetry = (n: Note) => n.status !== "processed" && (n.outages ?? 0) < MAX_OUTAGES && ((n.attempts ?? 0) < MAX_ATTEMPTS || !n.retryAt);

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
      (n) => willRetry(n) && (n.retryAt ?? 0) <= Date.now() && (!n.device || n.device === me),
    );
    pending.sort((a, b) => a.createdAt - b.createdAt);
    for (const { id } of pending) {
      // Look again: it may have been edited or deleted while the ones before it were organized.
      const note = await changeNote(id, (n) => (willRetry(n) ? { ...n, status: "processing" } : null));
      if (!note) continue;
      onChange?.();
      try {
        const projects = await d.getAll("projects");
        const { open, refs } = openList(note, await d.getAll("items"), projects);
        const res = await fetch("/api/process", {
          method: "POST",
          headers: { "content-type": "application/json", "x-sb-passcode": code },
          body: JSON.stringify({
            text: note.body,
            today: todayISO(new Date(note.updatedAt)), // "tomorrow" counts from when it was written, not from when it got online
            timezone: Intl.DateTimeFormat().resolvedOptions().timeZone,
            projects: projects.map((p) => ({ name: p.name, area: p.area, description: p.description })),
            people: await knownPeople(),
            image: note.source === "image",
            open,
            chosen: note.pinned && {
              projects: projects.filter((p) => note.pinned!.projects.includes(p.id)).map((p) => p.name),
              area: note.pinned.area,
            },
          }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new (res.status === 429 || res.status >= 500 ? Outage : Error)(data.error ?? `HTTP ${res.status}`);
        if (await applyProcessed(note.id, data as ProcessedNote, note.body, refs)) processed++;
      } catch (e) {
        lastError = e instanceof Error ? e.message : String(e);
        const error = lastError;
        const setup = /passcode|API key|not set/i.test(error);
        const wait = (n: number) => Date.now() + WAIT_MINUTES[Math.min(n, WAIT_MINUTES.length - 1)] * 60000;
        await changeNote(id, (n) => {
          if (n.body !== note.body) return null; // edited meanwhile: the new text is still queued
          if (setup || e instanceof TypeError) return { ...n, status: "pending", error }; // TypeError: network dropped
          if (e instanceof Outage) return { ...n, status: "error", error, outages: (n.outages ?? 0) + 1, retryAt: wait(n.outages ?? 0) };
          return { ...n, status: "error", error, attempts: (n.attempts ?? 0) + 1, retryAt: wait(n.attempts ?? 0) };
        });
        if (setup || e instanceof Outage) break; // the others would fail too
      }
      onChange?.();
    }
  } finally {
    running = false;
  }
  return { processed, error: lastError };
}

async function applyProcessed(noteId: string, p: ProcessedNote, sentBody: string, refs: Map<string, string>): Promise<boolean> {
  const d = await db();
  const tx = d.transaction(["notes", "items", "projects", "suggestions"], "readwrite");
  const note = await tx.objectStore("notes").get(noteId);
  if (!note) return false;
  if (note.body !== sentBody) return false; // edited meanwhile: the new text is still queued

  const [projects, items, suggestions] = [await tx.objectStore("projects").getAll(), await tx.objectStore("items").getAll(), await tx.objectStore("suggestions").getAll()];
  const plan = planNote(note, p, { projects, items, suggestions, refs }, uid);
  for (const x of plan.projects) await tx.objectStore("projects").put(x);
  for (const id of plan.removeItems) await tx.objectStore("items").delete(id);
  for (const x of plan.items) await tx.objectStore("items").put(x);
  for (const id of plan.removeSuggestions) await tx.objectStore("suggestions").delete(id);
  for (const x of plan.suggestions) await tx.objectStore("suggestions").put(x);

  await tx.objectStore("notes").put(plan.note);
  await tx.done;
  return true;
}

/** Compact text snapshot of the brain for the Ask view. */
export async function brainContext(): Promise<string> {
  const d = await db();
  const [projects, items, notes] = await Promise.all([d.getAll("projects"), d.getAll("items"), d.getAll("notes")]);
  const pname = new Map(projects.map((p) => [p.id, p.name]));
  const open = items.filter((i) => i.status === "open");
  const lines: string[] = [`## ${aboutContext(await d.getAll("about"))}`];
  lines.push("\n## Projects");
  for (const p of projects) lines.push(`- ${p.name} [${p.area}]${p.description ? `: ${p.description}` : ""}`);
  lines.push("\n## Open items");
  for (const i of open)
    lines.push(
      `- (${i.type}, ${i.priority}${i.due ? `, due ${i.due}` : ""}${i.later && i.later > todayISO() ? `, put off until ${i.later}` : ""}${i.someday ? ", someday" : ""}) ${i.text}${i.person ? ` [person: ${i.person}]` : ""}${
        i.projectId ? ` [project: ${pname.get(i.projectId)}]` : ""
      }`,
    );
  lines.push("\n## Notes (newest first)");
  const sorted = [...notes].sort((a, b) => b.createdAt - a.createdAt).slice(0, 150);
  for (const n of sorted) {
    const date = todayISO(new Date(n.createdAt));
    const body = n.body.length > 1500 ? n.body.slice(0, 1500) + "…" : n.body;
    lines.push(`### ${n.title} (${date})${n.summary ? `\nSummary: ${n.summary}` : ""}\n${body}`);
  }
  const feed = await kvGet<GoogleFeed>("googleFeed");
  if (feed?.accounts.length) lines.push(`\n## Google (as of ${new Date(feed.at).toLocaleString()})\n${feedContext(feed)}`);
  const slots = openSlots(await d.getAll("slots"), feed ?? null, await cachedWeather());
  if (slots.length) lines.push(`\n## Times SB suggested in My week, not decided yet\n${slots.map((s) => `- ${s.date} ${s.time}, ${s.minutes} min: ${s.title}`).join("\n")}`);
  const weather = await cachedWeather();
  if (weather && Date.now() - weather.at < 86400000) lines.push(`\n## ${weatherContext(weather)}`);
  return lines.join("\n");
}

export const cachedGoogle = async () => (await kvGet<GoogleFeed>("googleFeed")) ?? null;

/** Fetches schedule and inbox, keeping the last copy on the device for offline use. */
export async function refreshGoogle(maxAgeMs: number): Promise<GoogleFeed | null> {
  const old = (await kvGet<GoogleFeed>("googleFeed")) ?? null;
  const code = await passcode();
  if (!code || !navigator.onLine || (old?.accounts.length && Date.now() - old.at < maxAgeMs)) return old; // an empty copy may be from just before Google was connected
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

type CachedCards = CardFeed & { tried: number };
export const cachedCards = async (): Promise<Card[]> => (await kvGet<CachedCards>("homeCards"))?.cards ?? [];

/** Fetches the cards for the user's other pages. Kept on this device only: never synced, backed up or sent to the AI. */
export async function refreshCards(maxAgeMs: number): Promise<Card[]> {
  const old = (await kvGet<CachedCards>("homeCards")) ?? { on: false, cards: [], tried: 0 };
  const code = await passcode();
  if (!code || !navigator.onLine || Date.now() - old.tried < maxAgeMs) return old.cards;
  let next: CachedCards = { ...old, tried: Date.now() }; // failed tries count too, so a broken mailbox isn't asked every minute
  try {
    const res = await fetch("/api/cards", { headers: { "x-sb-passcode": code } });
    if (res.ok) next = { ...((await res.json()) as CardFeed), tried: next.tried };
  } catch {
    /* keep the last good copy */
  }
  await kvSet("homeCards", next);
  return next.cards;
}

/** What each page said when the user last looked at it, so changes stand out. Also only on this device. */
export type SeenCards = Record<string, { value?: string; detail: string }>;
export const seenCards = () => kvGet<SeenCards>("cardsSeen");
export const keepSeenCards = (s: SeenCards) => kvSet("cardsSeen", s);

/** Snow and weather, kept on this device so it also shows offline. */
export async function refreshWeather(maxAgeMs: number): Promise<Weather | null> {
  const old = (await kvGet<{ weather: Weather | null; tried: number }>("weather")) ?? { weather: null, tried: 0 };
  const code = await passcode();
  if (!code || !navigator.onLine || Date.now() - old.tried < maxAgeMs) return old.weather;
  const next = { ...old, tried: Date.now() };
  try {
    const res = await fetch("/api/weather", { headers: { "x-sb-passcode": code } });
    if (res.ok) next.weather = (await res.json()) as Weather;
  } catch {
    /* keep the last good copy */
  }
  await kvSet("weather", next);
  return next.weather;
}
export const cachedWeather = async () => (await kvGet<{ weather: Weather | null }>("weather"))?.weather ?? null;

/** Answers a change SB wasn't sure about. Returns a short message. */
export async function answerUpdate(id: string, yes: boolean): Promise<string> {
  const tx = (await db()).transaction(["items", "suggestions"], "readwrite");
  const s = await tx.objectStore("suggestions").get(id);
  const item = s?.update && (await tx.objectStore("items").get(s.update.itemId));
  if (!s || !item || s.status !== "pending") return "That to-do has already changed.";
  if (yes) {
    const r = apply(item, s);
    await tx.objectStore("items").put(r.item);
    await tx.objectStore("suggestions").put(r.suggestion);
  } else await tx.objectStore("suggestions").put({ ...s, status: "rejected" });
  await tx.done;
  return yes ? "Updated." : "Left as it was.";
}

export async function undoUpdate(id: string): Promise<string> {
  const tx = (await db()).transaction(["items", "suggestions"], "readwrite");
  const s = await tx.objectStore("suggestions").get(id);
  if (!s?.update || s.status !== "approved") return "Already undone.";
  const item = await tx.objectStore("items").get(s.update.itemId);
  if (s.update.extra) await tx.objectStore("items").put(s.update.extra);
  else if (item) await tx.objectStore("items").put(revert(item, s.update));
  await tx.objectStore("suggestions").put({ ...s, status: "rejected" });
  await tx.done;
  return s.update.extra ? "Added." : item ? "Undone." : "That to-do no longer exists.";
}

/** Asks the server for today's Heads up, once a day and not before 5am. True if there is something new to sync. */
export async function refreshHeads(again = false): Promise<boolean> {
  const code = await passcode();
  if (!code || !navigator.onLine) return false;
  const day = todayISO();
  if (!again) {
    if (new Date().getHours() < 5) return false;
    const last = await kvGet<{ day: string; at: number; ok: boolean }>("headsAsked");
    if (last?.day === day && (last.ok || Date.now() - last.at < 30 * 60000)) return false;
  }
  await kvSet("headsAsked", { day, at: Date.now(), ok: false });
  const res = await fetch("/api/heads", { method: "POST", headers: { "content-type": "application/json", "x-sb-passcode": code }, body: JSON.stringify({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, again }) });
  if (!res.ok) throw new Error((await res.json().catch(() => null))?.error ?? "SB couldn't look ahead just now.");
  await kvSet("headsAsked", { day, at: Date.now(), ok: true });
  return ((await res.json()) as { ran: boolean }).ran;
}

/** A new plan each Sunday or when asked, and new times once a day for any that no longer fit. */
export async function refreshWeek(again = false): Promise<boolean> {
  const code = await passcode();
  let fix = false;
  if (!again) {
    const google = await kvGet<GoogleFeed>("googleFeed");
    if (!code || !navigator.onLine || !google?.accounts.length || new Date().getHours() < 5) return false;
    if (Date.now() - ((await kvGet<number>("weekAsked")) ?? 0) < 3600000) {
      const weather = await cachedWeather();
      const stale = (await (await db()).getAll("slots")).some((s) => s.status === "new" && s.start > Date.now() && misfit(s, google, weather));
      if (!stale || Date.now() - ((await kvGet<number>("weekFixAsked")) ?? 0) < 3600000) return false;
      fix = true;
    }
  }
  await kvSet(fix ? "weekFixAsked" : "weekAsked", Date.now());
  const res = await fetch("/api/week", { method: "POST", headers: { "content-type": "application/json", "x-sb-passcode": code }, body: JSON.stringify({ tz: Intl.DateTimeFormat().resolvedOptions().timeZone, again, fix }) });
  const data = await res.json().catch(() => null);
  if (!res.ok) throw new Error(data?.error ?? "SB couldn't plan just now. Try again in a minute.");
  return data.ran;
}

/** Saves something about the user, with any password or key taken out. */
export async function saveAbout(id: string, raw: string) {
  const text = scrubSecrets(raw).text.trim();
  const d = await db();
  if (text) await d.put("about", { id, text, updatedAt: Date.now() });
  else await d.delete("about", id);
}
export async function answerGuess(a: About, yes: boolean) {
  await (await db()).put("about", yes ? { id: a.id, text: a.text, updatedAt: Date.now() } : { ...a, status: "no", updatedAt: Date.now() });
}

/** Puts a to-do SB proposed on the list, with a short note to hang it on. */
export async function addFromHead(h: Head) {
  const now = Date.now();
  const id = uid();
  const tx = (await db()).transaction(["notes", "items"], "readwrite");
  await tx.objectStore("notes").put({ id, title: h.subject!, body: `${h.title}\n${h.why}`, createdAt: now, updatedAt: now, source: "heads-up", status: "processed", area: h.area, projects: [], tags: [], secretsRemoved: 0 });
  await tx.objectStore("items").put({ id: uid(), noteId: id, type: "action", text: h.subject!, due: h.date ?? null, priority: "medium", status: "open", createdAt: now });
  await tx.done;
}
