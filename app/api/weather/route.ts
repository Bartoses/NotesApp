import { NextResponse } from "next/server";
import { checkPasscode } from "@/lib/server-auth";
import { getWeather } from "@/lib/server-weather";

export const maxDuration = 60;

export async function GET(req: Request) {
  const denied = await checkPasscode(req);
  if (denied) return denied;
  try {
    return NextResponse.json(await getWeather(), { headers: { "cache-control": "no-store" } });
  } catch (e) {
    console.error("weather failed:", e instanceof Error ? e.message : "unknown");
    return NextResponse.json({ error: "The weather couldn't be reached." }, { status: 502 });
  }
}
