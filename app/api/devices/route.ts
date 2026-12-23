import { NextResponse } from "next/server";
import { allowNewDevices, checkPasscode } from "@/lib/server-auth";

/** Lets new devices sign in again after too many wrong passcodes. */
export async function POST(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  await allowNewDevices();
  return NextResponse.json({ ok: true });
}
