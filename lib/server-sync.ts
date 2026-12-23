import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { Pool } from "pg";
import { SYNC_SCHEMA } from "./sync-schema";

// A Vercel (Neon) database sets DATABASE_URL and is used when present.
// Otherwise SB falls back to its private area in Supabase.
const DATABASE_URL = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
export const STORE = DATABASE_URL ? "vercel" : "supabase";

// Publishable key: safe to ship by design. It grants nothing on SB's data without
// the token below. Override with env vars to move SB to its own database.
const URL = process.env.SB_SUPABASE_URL ?? "https://sbzekdbkqafblpkibhkg.supabase.co";
const KEY = process.env.SB_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_qJQjjZqY-2Uoqfh7no07dg_kMqAuzNV";

export const MIN_SYNC_PASSCODE = 12;

let cached: { pass: string; token: string; key: Buffer } | null = null;

/** Slow derivation, so guessing passphrases against the database is expensive. */
function keys() {
  const pass = process.env.APP_PASSCODE ?? "";
  if (cached?.pass !== pass) {
    const out = scryptSync(pass, "sean-brain-sync-v1", 64, { N: 1 << 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
    cached = { pass, token: out.subarray(0, 32).toString("hex"), key: out.subarray(32) };
  }
  return cached;
}

/** The record key is authenticated too, so ciphertexts can't be swapped between records. */
export function encrypt(plain: string, recordKey: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", keys().key, iv);
  c.setAAD(Buffer.from(recordKey));
  const body = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), body]).toString("base64");
}

export function decrypt(data: string, recordKey: string): string {
  const buf = Buffer.from(data, "base64");
  const d = createDecipheriv("aes-256-gcm", keys().key, buf.subarray(0, 12));
  d.setAAD(Buffer.from(recordKey));
  d.setAuthTag(buf.subarray(12, 28));
  return Buffer.concat([d.update(buf.subarray(28)), d.final()]).toString("utf8");
}

let pool: Pool | null = null;
let ready: Promise<unknown> | null = null;

async function callPostgres(args: { p_since?: number; p_changes?: unknown[] }) {
  pool ??= new Pool({ connectionString: DATABASE_URL, max: 2, idleTimeoutMillis: 5000 });
  const p = pool;
  // The lock stops two cold starts from creating the tables at the same moment
  // (statements sent together run as one transaction).
  ready ??= p.query(`select pg_advisory_xact_lock(727275); ${SYNC_SCHEMA}`).catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  const res = await p.query("select public.sb_sync($1, $2, $3::jsonb) as data", [
    keys().token,
    args.p_since ?? 0,
    JSON.stringify(args.p_changes ?? []),
  ]);
  return res.rows[0].data;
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
  const data = await (DATABASE_URL ? callPostgres(args) : callSupabase(args));
  if (data.error === "unauthorized") throw new Error("Sync is locked to a different passphrase. Was APP_PASSCODE changed?");
  if (data.error === "storage_full") throw new Error("Sync storage is full.");
  if (data.error) throw new Error(`Sync failed: ${data.error}`);
  return data;
}
