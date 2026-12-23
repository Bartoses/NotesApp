import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import { NextResponse } from "next/server";
import { ProcessedNoteSchema, type ProcessRequest } from "@/lib/schema";
import { scrubSecrets } from "@/lib/secrets";
import { checkKey, checkPasscode } from "@/lib/server-auth";

export const runtime = "nodejs";
export const maxDuration = 300;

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

export async function POST(req: Request) {
  const denied = (await checkPasscode(req)) ?? checkKey();
  if (denied) return denied;

  let body: ProcessRequest;
  try {
    body = (await req.json()) as ProcessRequest;
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  if (!body.text?.trim()) return NextResponse.json({ error: "Empty note." }, { status: 400 });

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
  try {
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

    if (response.stop_reason === "refusal") {
      return NextResponse.json({ error: "The AI declined to process this note." }, { status: 422 });
    }
    if (response.stop_reason === "max_tokens" || !response.parsed_output) {
      return NextResponse.json({ error: "The note was too long to organize in one go. Try splitting it." }, { status: 422 });
    }
    return NextResponse.json(response.parsed_output);
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) {
      return NextResponse.json({ error: "Rate limited by Anthropic. Try again shortly." }, { status: 429 });
    }
    if (err instanceof Anthropic.AuthenticationError) {
      return NextResponse.json({ error: "The Anthropic API key is invalid." }, { status: 500 });
    }
    if (err instanceof Anthropic.APIError) {
      return NextResponse.json({ error: `AI error: ${err.message}` }, { status: 502 });
    }
    throw err;
  }
}
