import { keys } from "./server-crypto";
import { query } from "./server-db";

/** Name of the store. If it ever changes, devices compare everything afresh. */
export const STORE = "vercel";

export async function callSync(args: { p_since?: number; p_changes?: unknown[] }) {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [{ data }] = await query<{ data: any }>("select public.sb_sync($1, $2, $3::jsonb) as data", [keys().token, args.p_since ?? 0, JSON.stringify(args.p_changes ?? [])]);
  if (data.error === "unauthorized") throw new Error("The sync database belongs to a different server key. Was SB_SECRET changed?");
  if (data.error === "storage_full") throw new Error("Sync storage is full.");
  if (data.error) throw new Error(`Sync failed: ${data.error}`);
  return data;
}
