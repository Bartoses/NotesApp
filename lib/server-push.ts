import { createECDH } from "node:crypto";
import { sendNotification, type PushSubscription } from "web-push";
import { asOf, dueLabel, type Card } from "./cards";
import { focusList, headline } from "./focus";
import { cardsConfigured, fetchCards } from "./server-cards";
import { decrypt, encrypt } from "./server-crypto";
import { query, sign } from "./server-db";
import { feed, googleConfigured } from "./server-google";
import { offWork, type GoogleEvent } from "./google";
import { load } from "./server-capture";
import type { Item, Note, Project } from "./types";
import { lookAhead, todaysHeads } from "./server-heads";
import { getWeather } from "./server-weather";
import { planWeek } from "./server-week";
import { weatherLine } from "./weather";

export const BRIEF_HOUR = 7;
const LOOK_MS = 90000;

// The push signing key is derived from SB_SECRET, so there is nothing extra to configure.
function vapid() {
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(sign("vapid"));
  return { publicKey: ecdh.getPublicKey().toString("base64url"), privateKey: ecdh.getPrivateKey().toString("base64url").padStart(43, "A") };
}
export const publicKey = () => vapid().publicKey;

/** Only the browsers' real push services, so the server can't be pointed at other addresses. */
export function validEndpoint(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    if (process.env.SB_PUSH_MOCK && endpoint.startsWith(process.env.SB_PUSH_MOCK)) return true;
    return u.protocol === "https:" && !u.port && /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch {
    return false;
  }
}

const id = (endpoint: string) => sign("push-id", endpoint).toString("hex");

export async function subscribe(sub: PushSubscription, tz: string) {
  new Intl.DateTimeFormat("en", { timeZone: tz }); // throws on an unknown zone
  await query(
    "insert into sb.push (id, payload, tz) values ($1, $2, $3) on conflict (id) do update set payload = excluded.payload, tz = excluded.tz",
    [id(sub.endpoint), encrypt(JSON.stringify(sub), `push:${id(sub.endpoint)}`), tz],
  );
}
export async function unsubscribe(endpoint: string) {
  await query("delete from sb.push where id = $1", [id(endpoint)]);
}

export interface Shows {
  cards: boolean; // a page card
  heads: boolean; // personal heads-ups, in words
}
/** What this device's brief may show on its lock screen. Pass values to change them. */
export async function briefShows(endpoint: string, to: Partial<Shows> = {}): Promise<Shows> {
  const rows = await query<Shows>("update sb.push set cards = coalesce($2::boolean, cards), heads = coalesce($3::boolean, heads) where id = $1 returning cards, heads", [id(endpoint), to.cards ?? null, to.heads ?? null]);
  return rows[0] ?? { cards: false, heads: false };
}

export function local(tz: string, now: Date) {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(now)
      .map((x) => [x.type, x.value]),
  );
  const sinceMidnight = (Number(p.hour) * 3600 + Number(p.minute) * 60 + Number(p.second)) * 1000 + now.getMilliseconds();
  return { day: `${p.year}-${p.month}-${p.day}`, hour: Number(p.hour), midnight: new Date(now.getTime() - sinceMidnight) };
}

export async function brief(tz: string, may: Shows, now = new Date()): Promise<{ title: string; body: string }> {
  const { day, midnight } = local(tz, now);
  const rows = await query<{ key: string; payload: string }>("select key, payload from sb.records where key like 'items:%' and not deleted");
  let items = rows.map((r) => JSON.parse(decrypt(r.payload, r.key)) as Item);
  const lines: string[] = [];
  let off = false;
  if (googleConfigured) {
    const end = midnight.getTime() + 86400000;
    const today: GoogleEvent[] = await feed(midnight).then(
      (f) => ((off = offWork(f.events, day, midnight.getTime())), f.events).filter((e) => (e.allDay ? e.start <= day && day < e.end : Date.parse(e.start) >= now.getTime() && Date.parse(e.start) < end)),
      () => [],
    );
    const next = today.find((e) => !e.allDay && !e.off);
    if (next) lines.push(`First up, ${new Date(next.start).toLocaleTimeString("en-US", { timeZone: tz, hour: "numeric", minute: "2-digit" })}: ${next.title}`);
  }
  if (off) {
    // A day off: work stays out of it.
    const [projects, notes] = await Promise.all([load<Project>("projects"), load<Note>("notes")]);
    const area = new Map([...notes, ...projects].map((x) => [x.id, x.area]));
    items = items.filter((i) => ((i.projectId && area.get(i.projectId)) || area.get(i.noteId)) !== "work");
    lines.unshift("You're off work today.");
  }
  const focus = focusList(items, day);
  const shown = focus.slice(0, 3);
  // What SB noticed today, if anything. The to-dos still follow if this fails.
  const heads = (await todaysHeads(day).catch(() => [])).filter((h) => !off || h.area !== "work");
  const open = heads.filter((h) => may.heads || h.area === "work");
  for (const h of open) lines.push(`Heads up: ${h.title}`);
  const kept = heads.length - open.length;
  if (kept) lines.push(`${kept} personal heads-up${kept > 1 ? "s" : ""} in SB`);
  const snow = await getWeather().then((w) => weatherLine(w, now), () => null);
  if (snow) lines.push(snow.text);
  const cards: Card[] = (may.cards && cardsConfigured ? await fetchCards().catch(() => []) : []).filter((c) => !off || c.area !== "work");
  const top = cards.find((c) => c.urgent); // already sorted, most urgent first
  if (top) {
    const extra = [top.due && dueLabel(top.due, day).toLowerCase(), asOf(top, now.getTime(), tz)].filter(Boolean).join(", ");
    lines.push(`Do next: ${top.title}${top.detail ? `, ${top.detail}` : ""}${extra ? ` (${extra})` : ""}`);
  }
  for (const i of shown) lines.push(`• ${i.text}${i.due && i.due < day ? " (overdue)" : ""}`);
  const waiting = new Set(items.filter((i) => i.status === "open" && !i.someday && i.type === "follow_up" && i.person && !shown.includes(i)).map((i) => i.person));
  if (waiting.size) lines.push(`Waiting on: ${[...waiting].slice(0, 4).join(", ")}`);
  return {
    title: `Good morning. ${headline(focus, day, cards)}`,
    body: lines.join("\n") || "Capture something on your mind to get started.",
  };
}

interface Row extends Shows {
  id: string;
  payload: string;
  tz: string;
}
async function send(row: Row, message: { title: string; body: string }) {
  const sub = JSON.parse(decrypt(row.payload, `push:${row.id}`)) as PushSubscription;
  try {
    await sendNotification(sub, JSON.stringify(message), { vapidDetails: { subject: "https://sb-sean-brain.vercel.app", ...vapid() }, TTL: 4 * 3600, timeout: 10000 });
    return true;
  } catch (e) {
    const code = (e as { statusCode?: number }).statusCode;
    if (code === 404 || code === 410) await query("delete from sb.push where id = $1", [row.id]); // removed on the phone
    else console.error("push failed", code ?? e);
    return false;
  }
}

/** Runs hourly; sends to each device once, when it is 7am where that device is. */
export async function sendBriefs(now = new Date()): Promise<number> {
  let sent = 0;
  for (const row of await query<Row>("select id, payload, tz, cards, heads from sb.push")) {
    const { day, hour } = local(row.tz, now);
    if (hour !== BRIEF_HOUR) continue;
    const claimed = await query("update sb.push set last_day = $2 where id = $1 and last_day is distinct from $2 returning id", [row.id, day]);
    if (!claimed.length) continue;
    const look = lookAhead(row.tz, false, now).catch((e) => console.error("heads up failed:", e instanceof Error ? e.message : "unknown"));
    await Promise.race([look, new Promise((r) => setTimeout(r, LOOK_MS))]); // the brief never waits longer than this
    if (await send(row, await brief(row.tz, row, now))) sent++;
    // Sunday's plan for the week, ready before the app is opened. On other days this does nothing.
    if (new Date(`${day}T12:00:00Z`).getUTCDay() === 0) await planWeek(row.tz, "auto", now).catch((e) => console.error("my week failed:", e instanceof Error ? e.message : "unknown"));
  }
  return sent;
}

export async function sendTest(endpoint: string): Promise<boolean> {
  const [row] = await query<Row>("select id, payload, tz, cards, heads from sb.push where id = $1", [id(endpoint)]);
  return row ? send(row, await brief(row.tz, row)) : false;
}
