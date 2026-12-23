import { after } from "next/server";
import { capture, organizeInbox, type Captured } from "@/lib/server-capture";

export const maxDuration = 300;

// Siri reads the answer aloud, so replies are short sentences.
const SAY: Record<Captured, [number, string]> = {
  saved: [200, "Got it. Saved to SB."],
  denied: [401, "SB didn't accept the key. Make a new one in SB's settings."],
  empty: [400, "I didn't hear anything, so nothing was saved."],
  too_long: [413, "That note is too long. Nothing was saved."],
  limit: [429, "SB has reached today's limit for Siri notes. Nothing was saved."],
};

/** Adds a note from an iPhone shortcut. The key can add notes and nothing else. */
export async function POST(req: Request) {
  const key = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  const reply = (status: number, text: string) => new Response(text, { status, headers: { "content-type": "text/plain; charset=utf-8" } });
  try {
    const raw = await req.text();
    let text = raw;
    try {
      const j = JSON.parse(raw);
      text = typeof j === "string" ? j : typeof j?.text === "string" ? j.text : "";
    } catch {
      /* plain text is fine too */
    }
    const result = await capture(key, text);
    if (result === "saved") after(() => organizeInbox().catch((e) => console.error("inbox", e)));
    return reply(...SAY[result]);
  } catch (e) {
    console.error("capture failed", e);
    return reply(500, "SB had a problem, so the note was not saved.");
  }
}
