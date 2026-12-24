import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { createWorkKey, deleteWorkKey, setWorkWrite, workKey } from "@/lib/server-work";

const reply = (body: unknown) => NextResponse.json(body, { headers: { "cache-control": "no-store" } });

export async function GET(req: Request) {
  return (await checkPasscode(req)) ?? reply(await workKey());
}
export async function POST(req: Request) {
  return (await checkPasscode(req)) ?? reply({ key: await createWorkKey() });
}
/** Whether the assistant may also add and change work to-dos and notes. */
export async function PATCH(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  const { write } = (await req.json()) as { write: boolean };
  await setWorkWrite(write === true);
  return reply(await workKey());
}
export async function DELETE(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  await deleteWorkKey();
  return reply({ ok: true });
}
