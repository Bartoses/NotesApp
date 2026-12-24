// What SB knows about the user, in their own words, and the few things it points out each day.
import type { Area } from "./types";

export interface About {
  id: string; // a question's id, "mute:<kind>", or a random id for anything else
  text: string;
  because?: string; // why SB suggested it
  status?: "suggested" | "no"; // SB's own guesses, until approved; "no" is kept so it isn't suggested again
  updatedAt: number;
}

export const QUESTIONS: { id: string; label: string; ask: string; hint: string }[] = [
  { id: "week", label: "Usual week", ask: "What does a normal week look like?", hint: "Work hours, school or daycare runs, exercise, regular commitments." },
  { id: "family", label: "Family", ask: "Who's in your family, and what do you take care of?", hint: "Names, ages if you like, and what falls to you." },
  { id: "dates", label: "Dates to remember", ask: "Which dates should never slip?", hint: "Birthdays, anniversaries, renewals, season openers." },
  { id: "people", label: "People at work", ask: "Who matters most at work, and what do you need from each other?", hint: "Your manager, your team, the people you wait on." },
  { id: "work", label: "Work goals", ask: "What do you want to get done at work in the next 3 months?", hint: "Two or three things that would make it a success." },
  { id: "side", label: "Side projects", ask: "What matters now for Snow Pros and your other projects?", hint: "What's next, and what's stuck." },
  { id: "fun", label: "Hobbies", ask: "What do you love doing, and how often would you like to?", hint: "Skiing, sledding, hunting, trips, whatever refills you." },
  { id: "goals", label: "Life goals", ask: "What are you working toward this year?", hint: "Health, money, home, family, anything." },
  { id: "never", label: "Never let me miss", ask: "What should SB never let you miss?", hint: "The things that hurt when they slip." },
  { id: "quiet", label: "Leave me alone about", ask: "What should SB not bother you with?", hint: "Topics, times of day, kinds of reminders." },
];

export const KINDS = {
  waiting: "people who haven't replied",
  deadline: "deadlines coming up",
  clash: "clashes in your schedule",
  date: "birthdays and dates",
  quiet: "projects gone quiet",
  time: "time for you and your family",
  other: "other things",
} as const;
export type HeadKind = keyof typeof KINDS;

export interface Head {
  id: string;
  day: string; // the day it was made for
  kind: HeadKind;
  area: Area;
  title: string;
  why: string;
  action: "open_todo" | "nudge" | "hold" | "add_todo" | "none";
  itemId?: string; // open_todo
  subject?: string; // nudge: email subject; hold: event name; add_todo: the to-do
  body?: string; // nudge
  date?: string | null; // hold, add_todo
  time?: string | null; // hold
  minutes?: number | null; // hold
  status: "new" | "done" | "dismissed";
  createdAt: number;
}

export const known = (a: About) => !a.status && !a.id.startsWith("mute:") && !!a.text.trim();
export const guessed = (a: About) => a.status === "suggested";
export const headsFor = (heads: Head[], today: string, about: About[] = []) =>
  heads.filter((h) => h.day === today && h.status === "new" && !about.some((a) => a.id === `mute:${h.kind}`)).sort((a, b) => a.createdAt - b.createdAt).slice(0, 3);

/** The user's own words, for the AI. */
export function aboutContext(about: About[]): string {
  const label = new Map(QUESTIONS.map((q) => [q.id, q.label]));
  const lines = about.filter(known).map((a) => `- ${label.get(a.id) ?? "Also"}: ${a.text.replace(/\s+/g, " ").slice(0, 1500)}`);
  return `ABOUT SEAN (his own words):\n${lines.join("\n") || "(not filled in yet)"}`;
}
