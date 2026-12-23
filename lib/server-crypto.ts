import { createCipheriv, createDecipheriv, randomBytes, scryptSync } from "node:crypto";
import { hasSecret, sign } from "./server-db";

let cached: { pass: string; token: string; key: Buffer } | null = null;

/**
 * Storage token and encryption key. Normally derived from SB_SECRET, so the passphrase can be
 * short and can be changed freely. Without SB_SECRET they come from the passphrase, using a
 * slow derivation that makes guessing expensive.
 */
export function keys() {
  const pass = hasSecret ? "" : (process.env.APP_PASSCODE ?? "");
  if (!cached || cached.pass !== pass) {
    if (hasSecret) {
      cached = { pass, token: sign("sync-token").toString("hex"), key: sign("record-key") };
    } else {
      if (pass.length < 12) throw new Error("Without SB_SECRET on the server, the passphrase must be at least 12 characters.");
      const out = scryptSync(pass, "sean-brain-sync-v1", 64, { N: 1 << 16, r: 8, p: 1, maxmem: 128 * 1024 * 1024 });
      cached = { pass, token: out.subarray(0, 32).toString("hex"), key: out.subarray(32) };
    }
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
