import { keys } from "./server-crypto";
import { hasDatabase, query } from "./server-db";

// Uses the Vercel (Neon) database when connected, otherwise SB's private area in Supabase.
export const STORE = hasDatabase ? "vercel" : "supabase";

// Publishable key: safe to ship by design. It grants nothing on SB's data without
// the token below. Override with env vars to move SB to its own database.
const URL = process.env.SB_SUPABASE_URL ?? "https://sbzekdbkqafblpkibhkg.supabase.co";
const KEY = process.env.SB_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_qJQjjZqY-2Uoqfh7no07dg_kMqAuzNV";

async function callPostgres(args: { p_since?: number; p_changes?: unknown[] }) {
  const rows = await query<{ data: any }>("select public.sb_sync($1, $2, $3::jsonb) as data", [ // eslint-disable-line @typescript-eslint/no-explicit-any
    keys().token,
    args.p_since ?? 0,
    JSON.stringify(args.p_changes ?? []),
  ]);
  return rows[0].data;
}

async function callSupabase(args: { p_since?: number; p_changes?: unknown[] }) {
  const res = await fetch(`${URL}/rest/v1/rpc/sb_sync`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: KEY },
    body: JSON.stringify({ p_token: keys().token, ...args }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Sync database returned ${res.status}`);
  return res.json();
}

export async function callSync(args: { p_since?: number; p_changes?: unknown[] }) {
  const data = await (hasDatabase ? callPostgres(args) : callSupabase(args));
  if (data.error === "unauthorized") throw new Error("The sync database belongs to a different server key. Was SB_SECRET changed?");
  if (data.error === "storage_full") throw new Error("Sync storage is full.");
  if (data.error) throw new Error(`Sync failed: ${data.error}`);
  return data;
}
