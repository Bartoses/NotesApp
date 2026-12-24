"use client";
// Two-way sync. For every record we remember the version last seen in the cloud
// ("base"). Comparing that with the local copy tells us what was edited or deleted
// here, without the rest of the app having to track changes.
import { db, kvGet, kvSet, uid } from "./db";
import type { Note } from "./types";

const KINDS = ["projects", "notes", "items", "suggestions", "about", "heads", "slots"] as const;
type Kind = (typeof KINDS)[number];
interface RemoteRow {
  key: string;
  seq: number;
  deleted: boolean;
  json: string | null;
}

/** JSON with sorted keys, so equal records always compare equal. */
export function stable(v: unknown): string {
  return JSON.stringify(v, (_k, x) =>
    x && typeof x === "object" && !Array.isArray(x)
      ? Object.fromEntries(Object.entries(x).sort(([a], [b]) => (a < b ? -1 : 1)))
      : x,
  );
}

class StoreMoved extends Error {}

async function post<T>(code: string, body: unknown): Promise<T> {
  const res = await fetch("/api/sync", {
    method: "POST",
    headers: { "content-type": "application/json", "x-sb-passcode": code },
    body: JSON.stringify({ store: (await kvGet<string>("syncStore")) ?? "", ...(body as object) }),
  });
  const data = await res.json().catch(() => ({ error: `Sync failed (HTTP ${res.status}).` }));
  if (!res.ok) throw new Error(data.error);
  if (data.moved) {
    await resetSync();
    await kvSet("syncStore", data.store);
    throw new StoreMoved();
  }
  return data as T;
}

async function applyRemote(rows: RemoteRow[]) {
  const d = await db();
  const tx = d.transaction([...KINDS, "sync"], "readwrite");
  for (const row of rows) {
    const [kind, id] = [row.key.slice(0, row.key.indexOf(":")) as Kind, row.key.slice(row.key.indexOf(":") + 1)];
    if (!KINDS.includes(kind)) continue;
    const base = await tx.objectStore("sync").get(row.key);
    if (base && base.seq >= row.seq) continue; // our own push coming back
    const store = tx.objectStore(kind);
    const local = await store.get(id);
    const localJson = local ? stable(local) : null;
    const edited = localJson !== (base?.json ?? null);
    const remote = row.deleted ? null : JSON.parse(row.json!);
    const remoteJson = remote ? stable(remote) : null;
    await tx.objectStore("sync").put({ key: row.key, seq: row.seq, json: remoteJson });

    if (edited && localJson !== remoteJson) {
      if (local) {
        // Edited here too: keep ours (pushed next). If the text differs, keep theirs as a copy.
        if (kind === "notes" && remote && (remote as Note).body !== (local as Note).body) {
          const copy: Note = { ...(remote as Note), id: uid(), title: `${(remote as Note).title} (other version)` };
          await tx.objectStore("notes").put(copy);
        }
        continue;
      }
      // Deleted here but edited elsewhere: the edit wins, so nothing is lost.
    }
    if (remote) await store.put(remote);
    else await store.delete(id);
  }
  await tx.done;
}

async function pull(code: string): Promise<boolean> {
  let changed = false;
  for (;;) {
    const since = (await kvGet<number>("syncCursor")) ?? 0;
    const { rows } = await post<{ rows: RemoteRow[] }>(code, { since });
    if (!rows.length) return changed;
    await applyRemote(rows);
    await kvSet("syncCursor", rows[rows.length - 1].seq);
    changed = true;
  }
}

async function localChanges() {
  const d = await db();
  const bases = new Map((await d.getAll("sync")).map((b) => [b.key, b]));
  const out: { key: string; base: number; deleted: boolean; json: string | null }[] = [];
  const seen = new Set<string>();
  for (const kind of KINDS) {
    for (const rec of await d.getAll(kind)) {
      const key = `${kind}:${rec.id}`;
      seen.add(key);
      if (kind === "notes" && (rec as Note).status === "processing") continue;
      const json = stable(rec);
      const base = bases.get(key);
      if (base?.json !== json) out.push({ key, base: base?.seq ?? 0, deleted: false, json });
    }
  }
  for (const b of bases.values()) if (b.json !== null && !seen.has(b.key)) out.push({ key: b.key, base: b.seq, deleted: true, json: null });
  return out;
}

async function push(code: string) {
  const all = await localChanges();
  let skipped = 0;
  while (all.length) {
    const batch: typeof all = [];
    let size = 0;
    while (all.length && batch.length < 100 && (batch.length === 0 || size + (all[0].json?.length ?? 0) < 1_000_000)) {
      size += all[0].json?.length ?? 0;
      batch.push(all.shift()!);
    }
    const { accepted } = await post<{ accepted: { key: string; seq: number }[] }>(code, { changes: batch });
    const sent = new Map(batch.map((b) => [b.key, b]));
    const tx = (await db()).transaction("sync", "readwrite");
    for (const a of accepted) await tx.store.put({ key: a.key, seq: a.seq, json: sent.get(a.key)!.json });
    await tx.done;
    skipped += batch.length - accepted.length;
  }
  return skipped;
}

/** Forget what was synced and compare everything afresh. Notes are untouched. */
export async function resetSync() {
  await (await db()).clear("sync");
  await kvSet("syncCursor", 0);
}

/** Returns true if anything came in from another device. */
export async function syncNow(code: string): Promise<boolean> {
  try {
    return await syncOnce(code);
  } catch (e) {
    if (e instanceof StoreMoved) return syncOnce(code);
    throw e;
  }
}

async function syncOnce(code: string): Promise<boolean> {
  let changed = await pull(code);
  // A skipped record was changed elsewhere in the meantime: pull it, then try again.
  for (let i = 0; i < 3 && (await push(code)) > 0; i++) changed = (await pull(code)) || changed;
  return changed;
}
