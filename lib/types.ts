export type Area = "work" | "personal";
export type ItemType =
  | "action"
  | "follow_up"
  | "idea"
  | "decision"
  | "question"
  | "event"
  | "reference";
export const PRIORITIES = ["highest", "high", "medium", "low"] as const;
export type Priority = (typeof PRIORITIES)[number];
export type ItemStatus = "open" | "done" | "dismissed";

export interface Note {
  id: string;
  title: string;
  body: string; // secrets already removed
  createdAt: number;
  updatedAt: number;
  source: "typed" | "dictated" | "apple-notes" | "import" | "email" | "siri" | "heads-up" | "cursor" | "image";
  status: "pending" | "processing" | "processed" | "error";
  error?: string;
  summary?: string;
  area?: Area;
  projects: string[]; // project ids
  pinned?: { projects: string[]; area?: Area; priority?: Priority }; // chosen by hand while writing; the AI must keep these
  tags: string[];
  secretsRemoved: number;
  device?: string; // the only device that auto-organizes it, so synced notes aren't organized twice
  attempts?: number; // answers that were no good; stops retrying (and paying) after 3
  outages?: number; // times the AI couldn't be reached; keeps trying, less and less often
  retryAt?: number; // not before this time
}

/** Notes an assistant that can act never sees: their words came from other people, or they may draw on personal things. */
export const PRIVATE_SOURCES: Note["source"][] = ["email", "image", "heads-up"];

export interface Item {
  id: string;
  noteId: string;
  type: ItemType;
  text: string;
  projectId?: string;
  person?: string;
  due?: string | null; // YYYY-MM-DD
  later?: string | null; // put off: hidden from Focus until this day
  someday?: true | null; // kept, but off every to-do list until the user brings it back
  priority: Priority;
  edited?: ("due" | "later" | "priority" | "someday")[]; // set by the user, so organizing the note again keeps them
  wanted?: true; // an idea or fact from a note the user gave a priority, so it belongs with the to-dos
  status: ItemStatus;
  doneAt?: number; // when it was last marked done
  sourceQuote?: string;
  createdAt: number;
}

export interface Project {
  id: string;
  name: string;
  area: Area;
  description?: string;
  color: string;
  isNew: boolean; // created automatically, not yet reviewed
  createdAt: number;
}

export interface TodoUpdate {
  itemId: string;
  change: "done" | "drop" | "put_off" | "due" | "highest_priority" | "high_priority" | "normal_priority" | "low_priority" | "same" | "added";
  date?: string | null;
  patch: Partial<Item>;
  before?: Partial<Item>; // what the patch replaced
  extra?: Item; // for "same": the repeated to-do that wasn't added
}

export interface Suggestion {
  id: string;
  noteId: string;
  kind: "calendar_event" | "email_draft" | "todo_update";
  update?: TodoUpdate; // for todo_update; "approved" means it was made and can be undone
  title: string;
  details: string;
  date?: string | null; // YYYY-MM-DD
  time?: string | null; // HH:MM 24h
  durationMinutes?: number | null;
  location?: string | null;
  to?: string | null;
  by?: "cursor"; // made by the work assistant, not heard in a note
  status: "pending" | "approved" | "rejected";
  createdAt: number;
}
