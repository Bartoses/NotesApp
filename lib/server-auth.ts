import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { hasDatabase, hasSecret, query, same, sign } from "./server-db";

// Single-user protection: every request must carry the app passphrase (APP_PASSCODE).
//
// The passphrase may be short, so guessing is limited: a device that has never signed in
// draws from one shared budget of wrong guesses. When it runs out, no new device can sign
// in until a device that is already signed in allows it again (or APP_PASSCODE is changed).
// Devices that are signed in hold a cookie and are never affected.
export const MAX_GUESSES = 20;
const COOKIE = "sb_device";

const deviceToken = () => sign("device", process.env.APP_PASSCODE).toString("hex");
const phraseId = () => sign("phrase", process.env.APP_PASSCODE).toString("hex");
const deny = (error: string, status: number) => NextResponse.json({ error }, { status });

export async function checkPasscode(req: Request): Promise<NextResponse | null> {
  const expected = process.env.APP_PASSCODE;
  if (!expected) return deny("APP_PASSCODE is not set on the server.", 500);
  const got = req.headers.get("x-sb-passcode") ?? "";
  if (!got) return deny("Wrong passcode.", 401);

  if (!hasDatabase || !hasSecret) {
    // No way to count guesses here, so only a long passphrase is safe.
    if (expected.length < 12) return deny("A short passphrase needs a database and SB_SECRET on the server.", 500);
    return same(got, expected) ? null : deny("Wrong passcode.", 401);
  }

  const jar = await cookies();
  if (same(jar.get(COOKIE)?.value ?? "", deviceToken())) {
    return same(got, expected) ? null : deny("Wrong passcode.", 401);
  }

  // Take a guess from the budget before comparing, so parallel guesses can't slip past it.
  await query("insert into sb.guesses (phrase) values ($1) on conflict do nothing", [phraseId()]);
  const taken = await query("update sb.guesses set used = used + 1 where phrase = $1 and used < $2 returning used", [phraseId(), MAX_GUESSES]);
  if (!taken.length) {
    return deny("New devices are locked after too many wrong passcodes. On a device that already works, open Settings and tap Allow new devices.", 423);
  }
  if (!same(got, expected)) return deny("Wrong passcode.", 401);
  await query("update sb.guesses set used = greatest(used - 1, 0) where phrase = $1", [phraseId()]);
  jar.set(COOKIE, deviceToken(), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 400 * 86400 });
  return null;
}

export async function wrongGuesses(): Promise<number> {
  if (!hasDatabase || !hasSecret) return 0;
  const rows = await query<{ used: number }>("select used from sb.guesses where phrase = $1", [phraseId()]);
  return rows[0]?.used ?? 0;
}

export async function allowNewDevices() {
  await query("update sb.guesses set used = 0 where phrase = $1", [phraseId()]);
}

export function checkKey(): NextResponse | null {
  if (!process.env.ANTHROPIC_API_KEY) return deny("ANTHROPIC_API_KEY is not set on the server.", 500);
  return null;
}
