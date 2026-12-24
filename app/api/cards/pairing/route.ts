import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { cardsConfigured, pairingCode } from "@/lib/server-cards";

/** The code that links the mailbox to SB. Null while the feature is off. */
export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  return NextResponse.json({ code: cardsConfigured ? pairingCode() : null }, { headers: { "cache-control": "no-store" } });
}
