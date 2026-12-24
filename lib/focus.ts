import type { Card } from "./cards";
import { PRIORITIES, type Item } from "./types";

const TASKS = new Set<Item["type"]>(["action", "follow_up", "event", "question"]);

/** To-dos, plus anything the user gave a priority: an idea marked Highest is something to act on. */
export const isTask = (i: Item) => TASKS.has(i.type) || !!i.wanted || i.priority === "highest" || !!i.edited?.includes("priority");
/** Belongs on a to-do list now: open, something to act on, and not kept for someday. */
export const onList = (i: Item) => i.status === "open" && isTask(i) && !i.someday;
/** Kept for someday: to-dos set aside, and ideas nobody has to act on. */
export const inSomeday = (i: Item) => i.status === "open" && (!!i.someday || (i.type === "idea" && !isTask(i)));
/** The coming day a to-do is about: when it returns, or else when it's due. */
export const dayOf = (i: Item, today: string): string | null => (i.later && i.later > today ? i.later : i.due && i.due > today ? i.due : null);
const rank = (i: Item) => PRIORITIES.indexOf(i.priority);
export const byImportance = (a: Item, b: Item) => rank(a) - rank(b) || (a.due ?? "9999").localeCompare(b.due ?? "9999") || a.createdAt - b.createdAt;

/** What matters now, best first: highest priority, then overdue, due today or put off until today, then high priority, then what's due soonest. */
export function focusList(items: Item[], today: string): Item[] {
  const bucket = (i: Item) => (i.priority === "highest" ? -1 : (i.due && i.due <= today) || i.later ? 0 : i.priority === "high" ? 1 : i.due ? 2 : 3);
  return items
    .filter((i) => onList(i) && !(i.later && i.later > today))
    .sort((a, b) => bucket(a) - bucket(b) || byImportance(a, b));
}

/** How many things can't wait: due by today, or marked Highest. */
export const pressingCount = (items: Item[], today: string, cards: Card[] = []) => focusList(items, today).filter((i) => i.priority === "highest" || (i.due && i.due <= today)).length + cards.filter((c) => c.urgent).length;

/** One calm line about the day; never a big scary number of "important" things. */
export function headline(focus: Item[], today: string, cards: Card[] = []): string {
  const urgent = cards.filter((c) => c.urgent);
  const due = [...focus, ...urgent].filter((i) => i.due && i.due <= today).length;
  if (due) return `${due} ${due === 1 ? "thing is" : "things are"} due.`;
  if (urgent.length === 1 && urgent[0].title.length <= 26) return `Take a look at ${urgent[0].title}.`;
  if (urgent.length) return `${urgent.length === 1 ? "One of your pages needs" : `${urgent.length} of your pages need`} attention.`;
  if (!focus.length) return "You're all clear.";
  return rank(focus[0]) < 2 ? "Nothing due today." : "Nothing urgent today.";
}
