import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { cardsConfigured } from "@/lib/server-cards";
import { briefCards, publicKey, sendTest, subscribe, unsubscribe, validEndpoint } from "@/lib/server-push";

export const maxDuration = 60;
const bad = (error: string) => NextResponse.json({ error }, { status: 400 });

export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  return NextResponse.json({ publicKey: publicKey() });
}

/** Turns the morning brief on for this device and sends one straight away as a preview. */
export async function POST(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const { subscription, tz } = await req.json();
  if (!validEndpoint(String(subscription?.endpoint)) || !subscription.keys?.p256dh || !subscription.keys?.auth) return bad("This browser's notifications aren't supported.");
  try {
    await subscribe({ endpoint: subscription.endpoint, keys: { p256dh: subscription.keys.p256dh, auth: subscription.keys.auth } }, String(tz));
  } catch (e) {
    if (e instanceof RangeError) return bad("Unknown time zone.");
    throw e;
  }
  return NextResponse.json({ ok: await sendTest(subscription.endpoint) });
}

/** Reads, or with "cards" changes, whether this device's brief may mention a page card. */
export async function PATCH(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const { endpoint, cards } = await req.json();
  return NextResponse.json({ available: cardsConfigured, cards: await briefCards(String(endpoint), typeof cards === "boolean" ? cards : undefined) });
}

export async function DELETE(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  await unsubscribe(String((await req.json()).endpoint));
  return NextResponse.json({ ok: true });
}
