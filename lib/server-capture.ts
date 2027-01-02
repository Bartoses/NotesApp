import { randomBytes, randomUUID } from "node:crypto";
import { planNote } from "./plan";
import { scrubSecrets } from "./secrets";
import { organize } from "./server-ai";
import { decrypt, encrypt, keys } from "./server-crypto";
import { query, same, sign } from "./server-db";
import { local } from "./server-push";
import type { Item, Note, Project, Suggestion } from "./types";
import { openList } from "./updates";

const PER_DAY = 200; // limits AI spending if the key ever leaks
const MAX_CHARS = 20000;
const hash = (key: string) => sign("capture", key).toString("hex");

/** Makes a new key and retires the old one. The key is only ever shown once. */
export async function createKey(device: string, tz: string): Promise<string> {
  new Intl.DateTimeFormat("en", { timeZone: tz }); // throws on an unknown zone
  const key = `sb_${randomBytes(24).toString("base64url")}`;
  await query(
    "insert into sb.capture_key (key_hash, device, tz) values ($1, $2, $3) on conflict (only_row) do update set key_hash = excluded.key_hash, device = excluded.device, tz = excluded.tz, day = null, used = 0",
    [hash(key), device, tz],
  );
  return key;
}
export const deleteKey = () => query("delete from sb.capture_key");
export const hasKey = async () => (await query("select 1 from sb.capture_key")).length > 0;

export type Captured = "saved" | "denied" | "empty" | "too_long" | "limit";

/** Stores the spoken note safely. Organizing happens afterwards. */
export async function capture(key: string, raw: string): Promise<Captured> {
  const [k] = await query<{ key_hash: string; device: string; tz: string }>("select key_hash, device, tz from sb.capture_key");
  if (!k || !same(hash(key), k.key_hash)) return "denied";
  const { text, removed } = scrubSecrets(raw);
  if (!text.trim()) return "empty";
  if (text.length > MAX_CHARS) return "too_long";
  const counted = await query(
    "update sb.capture_key set used = case when day = $1 then used + 1 else 1 end, day = $1 where day is distinct from $1 or used < $2 returning 1",
    [local(k.tz, new Date()).day, PER_DAY],
  );
  if (!counted.length) return "limit";
  const id = randomUUID();
  const now = Date.now();
  const note: Note = {
    id,
    title: text.trim().split("\n")[0].slice(0, 60),
    body: text.trim(),
    createdAt: now,
    updatedAt: now,
    source: "siri",
    status: "pending",
    projects: [],
    tags: [],
    secretsRemoved: removed.length,
    device: k.device, // if the server can't organize it, the phone that made the key will
  };
  await query("insert into sb.inbox (id, payload, device, tz) values ($1, $2, $3, $4)", [id, encrypt(JSON.stringify(note), `inbox:${id}`), k.device, k.tz]);
  return "saved";
}

export async function load<T extends { id: string }>(kind: string, seqs?: Map<string, number>): Promise<T[]> {
  const rows = await query<{ key: string; seq: string; payload: string }>("select key, seq, payload from sb.records where key like $1 and not deleted", [`${kind}:%`]);
  for (const r of rows) seqs?.set(r.key, Number(r.seq));
  return rows.map((r) => JSON.parse(decrypt(r.payload, r.key)) as T);
}

/** Organizes waiting notes and moves them into the synced records. Safe to run twice at once. */
export async function organizeInbox(): Promise<void> {
  for (;;) {
    const [row] = await query<{ id: string; payload: string; tz: string }>(
      `update sb.inbox set leased_until = now() + interval '6 minutes'
       where id = (select id from sb.inbox where leased_until is null or leased_until < now() order by id limit 1 for update skip locked)
       returning id, payload, tz`,
    );
    if (!row) return;
    const note = JSON.parse(decrypt(row.payload, `inbox:${row.id}`)) as Note;
    const records: [string, unknown][] = [];
    const seqs = new Map<string, number>(); // versions we read, so a newer edit from a device is never overwritten
    try {
      const [projects, items] = await Promise.all([load<Project>("projects"), load<Item>("items")]);
      const { open, refs } = openList(note, items, projects);
      const answer = await organize({
        text: note.body,
        today: local(row.tz, new Date(note.createdAt)).day,
        timezone: row.tz,
        projects: projects.map((p) => ({ name: p.name, area: p.area, description: p.description })),
        people: [...new Set(items.map((i) => i.person).filter((p): p is string => !!p))].sort(),
        open,
      });
      // The AI takes a while, so look again at what's there now.
      const known = { projects: await load<Project>("projects"), items: await load<Item>("items", seqs), suggestions: await load<Suggestion>("suggestions"), refs };
      const plan = planNote(note, answer, known, randomUUID);
      for (const p of plan.projects) records.push([`projects:${p.id}`, p]);
      records.push([`notes:${note.id}`, plan.note]);
      for (const i of plan.items) records.push([`items:${i.id}`, i]);
      for (const s of plan.suggestions) records.push([`suggestions:${s.id}`, s]);
    } catch (e) {
      console.error("organizing a Siri note failed; the phone will retry", e);
      records.length = 0;
    }
    // More than one batch would not be saved as a unit, so let the phone handle such a note.
    if (!records.length || records.length > 200) records.splice(0, records.length, [`notes:${note.id}`, note]);
    const changes = records.map(([key, value]) => ({ key, base: seqs.get(key) ?? 0, deleted: false, payload: encrypt(JSON.stringify(value), key) }));
    // Saved and removed from the inbox in one step: never lost, never doubled.
    const [saved] = await query<{ data: { error?: string; accepted?: { key: string; seq: number }[] } }>(
      `with held as materialized (select id from sb.inbox where id = $3 for update),
            saved as materialized (select public.sb_sync($1, 0, $2::jsonb) as data from held),
            gone as (delete from sb.inbox where id = $3 and exists (select 1 from saved where data->>'error' is null))
       select data from saved`,
      [keys().token, JSON.stringify(changes), row.id],
    );
    if (saved?.data.error) throw new Error(`Saving a Siri note failed: ${saved.data.error}`);
    // A to-do edited on a device in that very moment wasn't changed: ask in Review instead of claiming it was.
    const accepted = new Map((saved?.data.accepted ?? []).map((a) => [a.key, a.seq]));
    const ask = saved
      ? records.flatMap(([key, value]) => {
          const s = value as Suggestion;
          return key.startsWith("suggestions:") && s.kind === "todo_update" && s.status === "approved" && s.update?.change !== "same" && !accepted.has(`items:${s.update?.itemId}`)
            ? [{ key, base: accepted.get(key) ?? 0, deleted: false, payload: encrypt(JSON.stringify({ ...s, status: "pending" }), key) }]
            : [];
        })
      : [];
    if (ask.length) await query("select public.sb_sync($1, 0, $2::jsonb)", [keys().token, JSON.stringify(ask)]);
  }
}
