// Turns part of the brain into short plain text for another assistant: copied by hand, or read by the work connection.
import { byImportance, onList } from "./focus";
import { PRIORITIES, PRIVATE_SOURCES, type Area, type Item, type Note, type Priority, type Project } from "./types";

export interface Pick {
  area: "all" | Area;
  level: Priority | null; // this priority and above; null for all of them
  days: number | null; // added in the last so many days; null for any time
  project: string | null; // project id
  text: boolean; // the notes' own words as well
  ids?: boolean; // with a short id per to-do, so the work assistant can change it
}
export interface Brain {
  notes: Note[];
  items: Item[];
  projects: Project[];
}
const MAX_NOTES = 50;

/** The short id the work assistant uses for a to-do. */
export const shortId = (i: Item) => i.id.slice(0, 8);

/** Only what is clearly in the area: a note that also touches the other one stays out. */
export function within({ notes, projects }: Omit<Brain, "items">, area: Pick["area"]) {
  const pmap = new Map(projects.map((p) => [p.id, p]));
  const nmap = new Map(notes.map((n) => [n.id, n]));
  const noteIn = (n: Note | undefined) => {
    if (area === "all") return true;
    const areas = [...(n?.area ? [n.area] : []), ...(n?.projects ?? []).flatMap((id) => pmap.get(id)?.area ?? [])];
    return areas.length > 0 && areas.every((a) => a === area);
  };
  const itemIn = (i: Item) => (area === "all" ? true : i.projectId && pmap.has(i.projectId) ? pmap.get(i.projectId)!.area === area : noteIn(nmap.get(i.noteId)));
  return { noteIn, itemIn };
}

export function exportText({ notes, items, projects }: Brain, pick: Pick, now = Date.now()): { text: string; todos: number; notes: number } {
  const pmap = new Map(projects.map((p) => [p.id, p]));
  const since = pick.days === null ? 0 : now - pick.days * 86400000;
  const { noteIn, itemIn } = within({ notes, projects }, pick.area);

  const todos = items
    .filter((i) => onList(i) && itemIn(i) && i.createdAt >= since && (!pick.project || i.projectId === pick.project))
    .filter((i) => !pick.level || PRIORITIES.indexOf(i.priority) <= PRIORITIES.indexOf(pick.level))
    .sort(byImportance);
  // Emails were written by other people, so their text never goes to an assistant that can act. Heads up may draw on personal things.
  const words = pick.text
    ? notes
        .filter((n) => !PRIVATE_SOURCES.includes(n.source) && noteIn(n) && n.createdAt >= since && (!pick.project || n.projects.includes(pick.project)))
        .filter((n) => !pick.level || todos.some((i) => i.noteId === n.id))
        .sort((a, b) => b.createdAt - a.createdAt)
        .slice(0, MAX_NOTES)
    : [];

  const day = (t: number) => new Date(t).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "America/Denver" });
  const out = [`# My notes from SB, ${day(now)}`];
  const groups = new Map<string, Item[]>();
  for (const i of todos) {
    const name = pmap.get(i.projectId ?? "")?.name ?? "No project";
    groups.set(name, [...(groups.get(name) ?? []), i]);
  }
  for (const [name, list] of groups) {
    out.push(`\n## ${name}`);
    for (const i of list) {
      const more = [i.due && `due ${i.due}`, i.person && !i.text.toLowerCase().includes(i.person.toLowerCase()) && `with ${i.person}`].filter(Boolean).join(", ");
      out.push(`- [${i.priority}] ${i.text}${more ? ` (${more})` : ""}${pick.ids ? ` {id: ${shortId(i)}}` : ""}`);
    }
  }
  if (words.length) out.push("\n# Notes in full");
  for (const n of words) {
    const body = n.body.length > 6000 ? `${n.body.slice(0, 6000)}…` : n.body;
    out.push(`\n## ${n.title} (${[day(n.createdAt), ...n.projects.flatMap((id) => pmap.get(id)?.name ?? [])].join(", ")})\n${body.trim()}`);
  }
  if (!todos.length && !words.length) out.push("\nNothing matches.");
  return { text: out.join("\n"), todos: todos.length, notes: words.length };
}
