import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { createWorkKey, deleteWorkKey, workKey } from "@/lib/server-work";

const reply = (body: unknown) => NextResponse.json(body, { headers: { "cache-control": "no-store" } });

export async function GET(req: Request) {
  return (await checkPasscode(req)) ?? reply(await workKey());
}
export async function POST(req: Request) {
  return (await checkPasscode(req)) ?? reply({ key: await createWorkKey() });
}
export async function DELETE(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  await deleteWorkKey();
  return reply({ ok: true });
}
