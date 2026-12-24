import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { driveAccounts } from "@/lib/server-drive";

export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  return NextResponse.json({ accounts: await driveAccounts() });
}
