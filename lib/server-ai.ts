import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { ProcessedNoteSchema, type ProcessedNote, type ProcessRequest } from "./schema";
import { scrubSecrets } from "./secrets";

const SYSTEM = `You are SB (Sean's Brain), the organizing engine of a personal notes app.
You receive one raw note: often dictated, messy, run-on, mixing work and personal life.
Turn it into structured data so nothing in it gets lost.

Rules:
- Match existing projects by meaning, not exact wording. Reuse the exact existing name when it fits.
- Only mark a project isNew when nothing existing fits. Name new projects short (2-4 words), the way the user would say them.
- One note can touch several projects. Personal topics (family, health, home, money, trips) get personal projects.
- Extract every action item, follow-up, idea, decision, open question and dated event. Long notes can have dozens; do not summarize them away.
- "follow_up" means waiting on or checking in with a specific person. Put that person in "person".
- Resolve relative dates ("next Tuesday", "in Jan") against today's date. Use null when no date is given; never invent one.
- Priority: high = blocking, time-sensitive, or tied to revenue/leadership asks; low = someday ideas.
- Suggestions: only propose a calendar event when the note names a meeting, deadline, or a time to do something, and an email draft only when the note says to send, ask or update someone. The user approves each one, so keep them few and specific.
- Text marked like "[... removed]" was a credential that was stripped. Ignore it. Never reproduce secrets.`;

/** A problem with this particular note, worth showing to the user as is. */
export class NoteError extends Error {}

/** Turns one raw note into a title, projects, to-dos and suggestions. */
export async function organize(body: ProcessRequest): Promise<ProcessedNote> {
  // Second line of defence: scrub again on the server.
  const { text } = scrubSecrets(body.text);
  const context = [
    `Today: ${body.today} (${body.timezone})`,
    `Existing projects:\n${
      body.projects.length
        ? body.projects.map((p) => `- ${p.name} [${p.area}]${p.description ? `: ${p.description}` : ""}`).join("\n")
        : "(none yet)"
    }`,
    ...(body.chosen?.projects.length ? [`The user already filed this note under: ${body.chosen.projects.join(", ")}. Keep these projects; add others only if clearly needed.`] : []),
    ...(body.chosen?.area ? [`The user marked this note as ${body.chosen.area}.`] : []),
    `Known people: ${body.people.length ? body.people.join(", ") : "(none yet)"}`,
  ].join("\n\n");

  const client = new Anthropic();
  // Streamed because long brain dumps produce a lot of output.
  const stream = client.beta.messages.stream({
    model: "claude-opus-5-5",
    max_tokens: 64000,
    betas: ["server-side-fallback-2026-07-01"],
    fallbacks: "default",
    output_config: { effort: "medium", format: betaZodOutputFormat(ProcessedNoteSchema) },
    system: SYSTEM,
    messages: [{ role: "user", content: `${context}\n\n<note>\n${text}\n</note>` }],
  });
  const response = await stream.finalMessage();
  if (response.stop_reason === "refusal") throw new NoteError("The AI declined to process this note.");
  if (response.stop_reason === "max_tokens" || !response.parsed_output) throw new NoteError("The note was too long to organize in one go. Try splitting it.");
  return response.parsed_output;
}
