// Turns the AI's answer into records. Shared by the app and by notes captured through Siri.
import type { ProcessedNote } from "./schema";
import type { Item, Note, Project, Suggestion } from "./types";
import { sameEvent } from "./calendar";
import { planUpdates } from "./updates";

const COLORS = ["#2f7d64", "#3b7ea6", "#c08a2d", "#b4553a", "#7a6bb0", "#5f8f3e", "#b05c86", "#4d6f8f"];

export interface Plan {
  note: Note;
  projects: Project[]; // newly created ones only
  items: Item[]; // to save: new ones, and existing ones that changed
  suggestions: Suggestion[];
  removeItems: string[];
  removeSuggestions: string[];
}
export interface Known {
  projects: Project[];
  items: Item[];
  suggestions: Suggestion[];
  refs: Map<string, string>; // the short ids the AI was given
}

export function planNote(note: Note, p: ProcessedNote, known: Known, uid: () => string): Plan {
  const now = Date.now();
  const existing = known.projects;
  // Match projects by name, ignoring case; otherwise create one, flagged for review.
  const byName = new Map(existing.map((x) => [x.name.toLowerCase(), x]));
  const created: Project[] = [];
  const ids: string[] = [];
  for (const pr of p.projects) {
    let proj = byName.get(pr.name.toLowerCase());
    if (!proj) {
      proj = {
        id: uid(),
        name: pr.name,
        area: pr.area,
        description: pr.description,
        color: COLORS[(existing.length + created.length) % COLORS.length],
        isNew: true,
        createdAt: now,
      };
      created.push(proj);
      byName.set(proj.name.toLowerCase(), proj);
    }
    ids.push(proj.id);
  }
  // Whatever the user picked by hand always stays, and comes first.
  const picked = (note.pinned?.projects ?? []).filter((id) => existing.some((x) => x.id === id));
  const projects = [...new Set([...picked, ...ids])];

  const byId = new Map(known.items.map((i) => [i.id, i]));
  const mine = known.items.filter((i) => i.noteId === note.id);
  const sugs = known.suggestions.filter((s) => s.noteId === note.id);
  // Never suggest an event twice: not one already added or waiting from any note, nor one turned down from this note.
  const taken = known.suggestions.filter((s) => s.kind === "calendar_event" && (s.status === "approved" || (s.noteId === note.id ? s.status === "rejected" : s.status === "pending")));
  const events = p.suggestions.filter((s, n) => s.kind !== "calendar_event" || !(taken.some((k) => sameEvent(k, s) || (k.noteId === note.id && k.status === "approved" && k.date === s.date && k.time === s.time)) || p.suggestions.slice(0, n).some((k) => k.kind === s.kind && sameEvent(k, s))));
  const earlier = sugs.filter((s) => s.kind === "todo_update" && s.status !== "pending");
  const save = new Map<string, Item>();
  const kept = new Set<string>();
  const repeats: Suggestion[] = [];
  const chosen = note.pinned?.priority; // picked while writing: it goes for every to-do in the note
  const raised: ProcessedNote["updates"] = [];

  // A priority was picked but nothing was pulled out: the note itself is the thing to do.
  const lines: ProcessedNote["items"] =
    chosen && !p.items.length && !p.updates?.length
      ? [{ existing: null, type: "action", text: p.title || note.title, project: null, person: null, due: null, priority: chosen, sourceQuote: "" }]
      : p.items;
  const imported = note.source === "apple-notes" || note.source === "import";
  const today = new Date(now - 86400000).toISOString().slice(0, 10); // a day to spare for time zones
  for (const it of lines) {
    const fresh: Item = {
      id: uid(),
      noteId: note.id,
      type: it.type,
      text: it.text,
      projectId: it.project ? byName.get(it.project.toLowerCase())?.id : projects[0],
      person: it.person ?? undefined,
      due: imported && it.due && it.due < today ? null : it.due, // long past, so not a deadline anymore
      priority: chosen ?? it.priority,
      ...(chosen && (it.type !== "reference" || lines.length === 1) ? { wanted: true as const } : {}),
      status: "open",
      sourceQuote: it.sourceQuote,
      createdAt: now,
    };
    const said = byId.get(known.refs.get(it.existing ?? "") ?? "");
    const same = (said && !kept.has(said.id) ? said : undefined) ?? mine.find((i) => !kept.has(i.id) && i.text.toLowerCase() === it.text.toLowerCase());
    if (!same) save.set(fresh.id, fresh);
    else if (same.noteId === note.id) {
      kept.add(same.id);
      if (same.status !== "open") continue; // already done or dropped: don't bring it back
      // The same to-do, organized again: keep it, with everything the user set by hand.
      const hand = Object.fromEntries((same.edited ?? []).map((k) => [k, same[k]]));
      save.set(same.id, { ...fresh, id: same.id, createdAt: same.createdAt, ...(same.edited ? { edited: same.edited } : {}), ...hand });
    } else if (same.status === "open") {
      // Already on the list from another note. Don't add it twice, but let the user add it anyway.
      const before = earlier.find((s) => s.update?.itemId === same.id && s.update.change === "same");
      if (before) {
        if (before.update?.extra) kept.add(before.update.extra.id); // the copy, if it was added anyway
        continue;
      }
      kept.add(same.id);
      if (chosen) raised.push({ id: it.existing!, change: chosen === "medium" ? "normal_priority" : `${chosen}_priority`, date: null, sure: true, quote: it.sourceQuote });
      repeats.push({
        id: uid(),
        noteId: note.id,
        kind: "todo_update",
        title: same.text,
        details: it.sourceQuote,
        status: "approved",
        createdAt: now,
        update: { itemId: same.id, change: "same", patch: {}, extra: fresh },
      });
    } else save.set(fresh.id, fresh);
  }

  const said = planUpdates(note, [...(p.updates ?? []), ...raised], known.refs, new Map([...byId, ...save]), earlier, uid);
  for (const i of said.changed) save.set(i.id, i);
  for (const u of p.updates ?? []) kept.add(known.refs.get(u.id) ?? ""); // talked about in the note, so still needed
  // To-dos that no longer appear in the note go, unless they were changed by hand or by a note.
  const removeItems = mine.filter((i) => i.status === "open" && !kept.has(i.id) && !i.edited?.length && !save.has(i.id)).map((i) => i.id);

  return {
    projects: created,
    items: [...save.values()],
    removeItems,
    removeSuggestions: sugs.filter((s) => s.status === "pending").map((s) => s.id),
    suggestions: [...events.map((s): Suggestion => ({ id: uid(), noteId: note.id, ...s, status: "pending", createdAt: now })), ...repeats, ...said.suggestions],
    note: {
      ...note,
      title: p.title || note.title,
      summary: p.summary,
      area: note.pinned?.area ?? p.area,
      tags: p.tags,
      projects,
      status: "processed",
      error: undefined,
      attempts: 0,
      outages: undefined,
      retryAt: undefined,
    },
  };
}
