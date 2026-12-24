import type { Card } from "./cards";
import type { Item } from "./types";

const PRIO = { high: 0, medium: 1, low: 2 } as const;
const TASKS = new Set<Item["type"]>(["action", "follow_up", "event", "question"]);

/** What matters now, best first: overdue, due today or put off until today, then high priority, then what's due soonest. */
export function focusList(items: Item[], today: string): Item[] {
  const bucket = (i: Item) => ((i.due && i.due <= today) || i.later ? 0 : i.priority === "high" ? 1 : i.due ? 2 : 3);
  return items
    .filter((i) => i.status === "open" && TASKS.has(i.type) && !(i.later && i.later > today))
    .sort((a, b) => bucket(a) - bucket(b) || PRIO[a.priority] - PRIO[b.priority] || (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.createdAt - b.createdAt);
}

/** One calm line about the day; never a big scary number of "important" things. */
export function headline(focus: Item[], today: string, cards: Card[] = []): string {
  const urgent = cards.filter((c) => c.urgent);
  const due = [...focus, ...urgent].filter((i) => i.due && i.due <= today).length;
  if (due) return `${due} ${due === 1 ? "thing is" : "things are"} due.`;
  if (urgent.length) return `${urgent.length === 1 ? "One of your pages needs" : `${urgent.length} of your pages need`} attention.`;
  if (!focus.length) return "You're all clear.";
  return focus[0].priority === "high" ? "Nothing due today. Here's what matters most." : "Nothing urgent today.";
}
