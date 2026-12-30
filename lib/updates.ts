// Changes to to-dos that already exist: made by hand, or heard in a note ("finished the survey").
import type { ProcessedNote, OpenItem } from "./schema";
import type { Item, Note, Project, Suggestion, TodoUpdate } from "./types";

type Said = ProcessedNote["updates"][number];
const HAND = ["due", "later", "priority", "someday"] as const;
const OWN_WORDS = new Set<Note["source"]>(["typed", "dictated", "siri"]);
/** More changes than this from one note looks like a misunderstanding, so all of them wait in Review. */
const MAX_AT_ONCE = 8;

export const realDay = (d: string | null | undefined): d is string => !!d && /^\d{4}-\d{2}-\d{2}$/.test(d) && !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d);

/** Hides a to-do from Focus until a day. A later deadline stays; an earlier one moves along. */
export const putOff = (i: Item, day: string): Partial<Item> => ({ later: day, due: i.due && i.due < day ? day : (i.due ?? null) });

/** A date or a priority brings a to-do back from Someday. */
const wake = (i: Item, patch: Partial<Item>): Partial<Item> => (i.someday && !("someday" in patch) && ("due" in patch || "later" in patch || "priority" in patch) ? { ...patch, someday: null } : patch);

/** Applies a change and remembers which parts were chosen by the user, so re-organizing the note keeps them. */
export function withPatch(i: Item, change: Partial<Item>): Item {
  const patch = wake(i, change);
  const edited = [...new Set([...(i.edited ?? []), ...HAND.filter((k) => k in patch)])];
  return { ...i, ...patch, ...(patch.status === "done" ? { doneAt: Date.now() } : {}), ...(edited.length ? { edited } : {}) };
}

/** The to-dos the AI may refer to, with short ids. Notes by others (emails, imports) can't touch the rest of the list. */
export function openList(note: Note, items: Item[], projects: Project[]): { open: OpenItem[]; refs: Map<string, string> } {
  const names = new Map(projects.map((p) => [p.id, p.name]));
  const mine = items.filter((i) => i.noteId === note.id);
  const others = OWN_WORDS.has(note.source) ? items.filter((i) => i.noteId !== note.id && i.status === "open").sort((a, b) => b.createdAt - a.createdAt) : [];
  const refs = new Map<string, string>();
  const open = [...mine, ...others].slice(0, 250).map((i, n) => {
    refs.set(`t${n + 1}`, i.id);
    return {
      id: `t${n + 1}`,
      text: i.text.slice(0, 200),
      person: i.person,
      due: i.due ?? undefined,
      project: i.projectId && names.get(i.projectId),
      fromThisNote: i.noteId === note.id || undefined,
      closed: i.status !== "open" || undefined,
    };
  });
  return { open, refs };
}

/** What a change means for a to-do. Null when it already is that way. */
export function patchFor(i: Item, u: Pick<Said, "change" | "date">): Partial<Item> | null {
  switch (u.change) {
    case "done":
      return { status: "done" };
    case "drop":
      return { status: "dismissed" };
    case "highest_priority":
    case "high_priority":
    case "normal_priority":
    case "low_priority": {
      const priority = ({ highest_priority: "highest", high_priority: "high", normal_priority: "medium", low_priority: "low" } as const)[u.change];
      return i.priority === priority && !i.someday ? null : { priority };
    }
    case "put_off":
      return realDay(u.date) && u.date !== i.later ? putOff(i, u.date) : null;
    case "due":
      return realDay(u.date) && u.date !== i.due ? { due: u.date, later: null } : null;
  }
}

const before = (i: Item, patch: Partial<Item>) => Object.fromEntries(Object.keys(patch).map((k) => [k, i[k as keyof Item] ?? null])) as Partial<Item>;

/** Puts a change on a to-do and records it, so it can be undone from any device. */
export function apply(i: Item, s: Suggestion): { item: Item; suggestion: Suggestion } {
  const u = { ...s.update!, patch: wake(i, s.update!.patch) };
  return { item: withPatch(i, u.patch), suggestion: { ...s, status: "approved", update: { ...u, before: before(i, u.patch) } } };
}

/** Takes a change back, but leaves alone anything changed again since. */
export function revert(i: Item, u: TodoUpdate): Item {
  const out: Record<string, unknown> = { ...i };
  for (const [k, v] of Object.entries(u.patch)) if ((out[k] ?? null) === (v ?? null)) out[k] = u.before?.[k as keyof Item] ?? null;
  return out as unknown as Item;
}

/** What a note says about to-dos that already exist. `earlier` holds what the same note changed before. */
export function planUpdates(note: Note, said: Said[], refs: Map<string, string>, items: Map<string, Item>, earlier: Suggestion[], uid: () => string) {
  const changed: Item[] = [];
  const suggestions: Suggestion[] = [];
  if (!OWN_WORDS.has(note.source)) return { changed, suggestions };
  const now = Date.now();
  for (const u of said) {
    const item = items.get(refs.get(u.id) ?? "");
    if (!item || item.status !== "open") continue;
    const patch = patchFor(item, u);
    if (!patch) continue;
    // Re-organizing a note must not repeat what it already did. A different date may be a correction, so ask.
    const before = earlier.filter((s) => s.update?.itemId === item.id && s.update.change === u.change);
    if (before.length && (!u.date || before.some((s) => s.update?.date === u.date))) continue;
    const s: Suggestion = {
      id: uid(),
      noteId: note.id,
      kind: "todo_update",
      title: item.text,
      details: u.quote,
      status: "pending",
      createdAt: now,
      update: { itemId: item.id, change: u.change, date: u.date, patch },
    };
    if (u.sure && !before.length && said.length <= MAX_AT_ONCE) {
      const r = apply(item, s);
      items.set(item.id, r.item);
      changed.push(r.item);
      suggestions.push(r.suggestion);
    } else suggestions.push(s);
  }
  return { changed, suggestions };
}

/** Changes still waiting for a yes or no; those whose to-do is gone or closed no longer matter. */
export const waitingUpdates = (suggestions: Suggestion[], items: Item[]): Suggestion[] => {
  const open = new Set(items.filter((i) => i.status === "open").map((i) => i.id));
  return suggestions.filter((s) => s.kind === "todo_update" && s.status === "pending" && s.update && open.has(s.update.itemId));
};
