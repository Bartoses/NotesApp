import { createHmac, timingSafeEqual } from "node:crypto";
import { Pool } from "pg";
import { SYNC_SCHEMA } from "./sync-schema";

// A Vercel (Neon) database sets DATABASE_URL and is used when present.
const DATABASE_URL = process.env.DATABASE_URL ?? process.env.POSTGRES_URL;
export const hasDatabase = Boolean(DATABASE_URL);

let pool: Pool | null = null;
let ready: Promise<unknown> | null = null;

export async function query<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  if (!DATABASE_URL) throw new Error("No database is connected.");
  pool ??= new Pool({ connectionString: DATABASE_URL, max: 2, idleTimeoutMillis: 5000 });
  const p = pool;
  // The lock stops two cold starts from creating the tables at the same moment
  // (statements sent together run as one transaction).
  ready ??= p.query(`select pg_advisory_xact_lock(727275); ${SYNC_SCHEMA}`).catch((e) => {
    ready = null;
    throw e;
  });
  await ready;
  return (await p.query(sql, params)).rows as T[];
}

/** A long random server secret. Everything stored is encrypted from this, not from the short passphrase. */
export const SECRET = process.env.SB_SECRET ?? "";
export const hasSecret = SECRET.length >= 32;

export const sign = (purpose: string, value = "") => createHmac("sha256", SECRET).update(`${purpose}\0${value}`).digest();

export function same(a: string, b: string): boolean {
  const [x, y] = [Buffer.from(a), Buffer.from(b)];
  return x.length === y.length && timingSafeEqual(x, y);
}
