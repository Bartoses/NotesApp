import { NextResponse } from "next/server";
import type { CardFeed } from "@/lib/cards";
import { checkPasscode } from "@/lib/server-auth";
import { cardsConfigured, fetchCards } from "@/lib/server-cards";

export const maxDuration = 30;

export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const reply = (body: CardFeed) => NextResponse.json(body, { headers: { "cache-control": "no-store" } });
  if (!cardsConfigured) return reply({ on: false, cards: [] });
  try {
    return reply({ on: true, cards: await fetchCards() });
  } catch (e) {
    console.error("home cards failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "Your pages couldn't be reached." }, { status: 502 });
  }
}
