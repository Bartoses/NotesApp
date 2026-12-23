// Guesses the theme of a note while it is being written. Runs entirely on the device:
// instant, free and offline. The AI makes the final call after the note is saved.
import type { Area, Item, Note, Project } from "./types";

const STOP = new Set(
  "about above after again all also always and any are around ask back because been before being but call can come could day did does doing done down each even every for from get give going good got had has have her here him his how into its just know last let like look made make many maybe more most much must need needs new next not now off once one only other our out over own people please put really right said same see send she should some soon start still such take talk than that the their them then there these they thing things think this those through time today tomorrow too two under until use very want was way week well were what when where which while who why will with work would yes yet you your meeting note notes follow update check idea set".split(" "),
);
const words = (s: string) => (s.toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) ?? []).map((w) => (w.length > 4 ? w.replace(/(ies|es|s)$/, "") : w));
const useful = (w: string) => (w.length > 2 || /\d/.test(w)) && !STOP.has(w);

export interface LiveIndex {
  projects: { project: Project; name: string[]; terms: Map<string, number> }[];
  people: string[];
}
export interface Guess {
  projects: Project[];
  area?: Area;
  people: string[];
}

export function buildIndex(projects: Project[], items: Item[], notes: Note[]): LiveIndex {
  const raw = projects.map((project) => {
    const count = new Map<string, number>();
    const add = (text: string, weight: number) => {
      for (const w of new Set(words(text))) if (useful(w)) count.set(w, (count.get(w) ?? 0) + weight);
    };
    add(project.description ?? "", 2);
    for (const i of items) if (i.projectId === project.id) add(i.text, 1);
    // Tags of a note about several projects say little about any one of them.
    for (const n of notes) if (n.projects.length === 1 && n.projects[0] === project.id) add(n.tags.join(" "), 2);
    return { project, name: [...new Set(words(project.name))], count };
  });
  // A word that appears in many projects is a weak clue for each.
  const spread = new Map<string, number>();
  for (const r of raw) for (const w of r.count.keys()) spread.set(w, (spread.get(w) ?? 0) + 1);
  return {
    projects: raw.map((r) => ({
      project: r.project,
      name: r.name,
      terms: new Map([...r.count].map(([w, c]) => [w, Math.min(c, 3) / (spread.get(w) ?? 1) ** 1.5])),
    })),
    people: [...new Set(items.map((i) => i.person).filter((p): p is string => !!p))],
  };
}

export function guess(text: string, index: LiveIndex): Guess {
  const all = new Set(words(text));
  if (!all.size) return { projects: [], people: [] };
  const scored = index.projects
    .map(({ project, name, terms }) => {
      const hits = name.filter((w) => all.has(w));
      let score = name.length && hits.length === name.length ? 6 : hits.filter(useful).length * 2;
      for (const w of all) score += terms.get(w) ?? 0;
      return { project, score };
    })
    .filter((s) => s.score >= 3)
    .sort((a, b) => b.score - a.score);
  const best = scored[0]?.score ?? 0;
  const projects = scored.filter((s) => s.score >= best * 0.45).slice(0, 3).map((s) => s.project);
  const people = index.people
    .filter((p) => {
      const first = p.split(/\s+/)[0];
      return first.length > 2 && new RegExp(`(?<![\\p{L}\\p{N}])${first.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?![\\p{L}\\p{N}])`, "iu").test(text);
    })
    .slice(0, 4);
  return { projects, area: projects[0]?.area, people };
}
