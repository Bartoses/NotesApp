import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";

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

export async function callSync(args: { p_since?: number; p_changes?: unknown[] }) {
  const res = await fetch(`${URL}/rest/v1/rpc/sb_sync`, {
    method: "POST",
    headers: { "content-type": "application/json", apikey: KEY },
    body: JSON.stringify({ p_token: keys().token, ...args }),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Sync database returned ${res.status}`);
  const data = await res.json();
  if (data.error === "unauthorized") throw new Error("Sync is locked to a different passphrase. Was APP_PASSCODE changed?");
  if (data.error === "storage_full") throw new Error("Sync storage is full.");
  if (data.error) throw new Error(`Sync failed: ${data.error}`);
  return data;
}
