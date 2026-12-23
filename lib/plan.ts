// Turns the AI's answer into records. Shared by the app and by notes captured through Siri.
import type { ProcessedNote } from "./schema";
import type { Item, Note, Project, Suggestion } from "./types";

const COLORS = ["#2f7d64", "#3b7ea6", "#c08a2d", "#b4553a", "#7a6bb0", "#5f8f3e", "#b05c86", "#4d6f8f"];

export interface Plan {
  note: Note;
  projects: Project[]; // newly created ones only
  items: Item[];
  suggestions: Suggestion[];
}

export function planNote(note: Note, p: ProcessedNote, existing: Project[], uid: () => string): Plan {
  const now = Date.now();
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

  return {
    projects: created,
    items: p.items.map((it) => ({
      id: uid(),
      noteId: note.id,
      type: it.type,
      text: it.text,
      projectId: it.project ? byName.get(it.project.toLowerCase())?.id : projects[0],
      person: it.person ?? undefined,
      due: it.due,
      priority: it.priority,
      status: "open",
      sourceQuote: it.sourceQuote,
      createdAt: now,
    })),
    suggestions: p.suggestions.map((s) => ({ id: uid(), noteId: note.id, ...s, status: "pending", createdAt: now })),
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
    },
  };
}
