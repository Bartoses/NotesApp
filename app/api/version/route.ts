import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/** Which build is live, so an open copy of SB can tell that it is out of date. */
export const GET = () => NextResponse.json({ build: process.env.SB_BUILD }, { headers: { "cache-control": "no-store" } });
