import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { createKey, deleteKey, hasKey } from "@/lib/server-capture";

export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  return NextResponse.json({ active: await hasKey() });
}
export async function POST(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const { device, tz } = await req.json();
  try {
    return NextResponse.json({ key: await createKey(String(device).slice(0, 80), String(tz)) });
  } catch (e) {
    if (e instanceof RangeError) return NextResponse.json({ error: "Unknown time zone." }, { status: 400 });
    throw e;
  }
}
export async function DELETE(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  await deleteKey();
  return NextResponse.json({ ok: true });
}
