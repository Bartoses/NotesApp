import { z } from "zod";

export const ProcessedNoteSchema = z.object({
  title: z.string().describe("Short title for the note, max 6 words"),
  summary: z.string().describe("One short sentence that adds something the title doesn't say"),
  area: z.enum(["work", "personal"]),
  tags: z.array(z.string()).describe("2-4 lowercase theme tags, e.g. monetization, permissions, family"),
  projects: z
    .array(
      z.object({
        name: z.string().describe("Use the exact existing project name when it matches; otherwise a short new name"),
        isNew: z.boolean().describe("true only if no existing project fits"),
        area: z.enum(["work", "personal"]),
        description: z.string().describe("One line describing the project (for new projects)"),
      }),
    )
    .describe("Projects this note touches, most relevant first"),
  items: z
    .array(
      z.object({
        existing: z.string().nullable().describe("ID from the to-do list when that to-do already says the same thing, else null"),
        type: z.enum(["action", "follow_up", "idea", "decision", "question", "event", "reference"]),
        text: z.string().describe("One short line, about 10 words at most, starting with a verb for actions"),
        project: z.string().nullable().describe("Project name from the projects list, or null"),
        person: z.string().nullable().describe("Person involved (who to follow up with / owner), or null"),
        due: z.string().nullable().describe("YYYY-MM-DD if a date or relative date is stated or strongly implied, else null"),
        priority: z.enum(["highest", "high", "medium", "low"]),
        sourceQuote: z.string().describe("Short verbatim fragment of the note this came from"),
      }),
    )
    .describe("Every actionable or notable thing in the note, each said once"),
  updates: z
    .array(
      z.object({
        id: z.string().describe("ID from the to-do list"),
        change: z.enum(["done", "put_off", "due", "drop", "highest_priority", "high_priority", "normal_priority", "low_priority"]),
        date: z.string().nullable().describe("YYYY-MM-DD for put_off and due, else null"),
        sure: z.boolean().describe("true only if the user clearly said it and exactly one to-do fits"),
        quote: z.string().describe("Short verbatim fragment of the note that says it"),
      }),
    )
    .describe("Changes the note reports to to-dos already on the list. Empty if none."),
  suggestions: z
    .array(
      z.object({
        kind: z.enum(["calendar_event", "email_draft"]),
        title: z.string(),
        details: z.string().describe("Event description, or the full email body"),
        date: z.string().nullable().describe("YYYY-MM-DD or null"),
        time: z.string().nullable().describe("HH:MM 24h or null"),
        durationMinutes: z.number().nullable(),
        location: z.string().nullable().describe("Where an event is: place name and address as given, else null"),
        to: z.string().nullable().describe("Recipient name for emails, else null"),
      }),
    )
    .describe("Only clearly useful calendar events or follow-up emails. Empty if none. The user approves each one."),
});

export type ProcessedNote = z.infer<typeof ProcessedNoteSchema>;

/** A to-do the note may refer to. */
export interface OpenItem {
  id: string; // short, only for this request
  text: string;
  person?: string;
  due?: string;
  project?: string;
  fromThisNote?: boolean;
  closed?: boolean;
}

export interface ProcessRequest {
  text: string;
  today: string; // YYYY-MM-DD
  timezone: string;
  projects: { name: string; area: "work" | "personal"; description?: string }[];
  people: string[];
  open?: OpenItem[];
  image?: boolean; // the text was read from a picture
  chosen?: { projects: string[]; area?: "work" | "personal" };
}
