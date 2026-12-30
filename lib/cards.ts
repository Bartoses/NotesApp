// One-line summaries of the user's other pages. They arrive from outside, so they are
// checked here and only ever shown as plain text.
import type { Area } from "./types";

export interface Card {
  id: string;
  area: Area;
  title: string;
  detail: string;
  value?: string;
  tone?: "good" | "bad";
  urgent: boolean;
  due?: string; // YYYY-MM-DD
  url: string;
  updatedAt: string;
}
export interface CardFeed {
  on: boolean; // false when the server has no mailbox set up
  cards: Card[];
}

const MAX_CARDS = 12;
const MAX_CHARS = 80;
const DAY = 86400000;

/** One plain line: no line breaks, control or text-direction characters, and not too long. */
function line(v: unknown): string {
  if (typeof v === "number" && Number.isFinite(v)) v = String(v);
  if (typeof v !== "string") return "";
  const s = v.slice(0, 2000).replace(/[\p{Cc}\p{Cf}\u2028\u2029]+/gu, " ").replace(/\s+/g, " ").trim();
  const chars = [...s];
  return chars.length > MAX_CHARS ? `${chars.slice(0, MAX_CHARS - 1).join("").trimEnd()}…` : s;
}

function safeUrl(v: unknown): string | null {
  if (typeof v !== "string" || v.length > 500) return null;
  try {
    const u = new URL(v);
    if (u.protocol !== "https:" || u.username || u.password || u.port) return null;
    const ok = u.hostname === "sled-trip-2027.vercel.app" || (u.hostname === "claude.ai" && /^\/artifact\/[^/]/.test(u.pathname));
    return ok ? u.href : null;
  } catch {
    return null;
  }
}

/**
 * Where a card's link goes. An iPhone hands claude.ai links to the Claude app, and closing the page there leaves the user in Claude.
 * Claude leaves out links with this ending (see claude.ai/.well-known/apple-app-site-association), so they open over SB instead.
 */
export function openUrl(url: string): string {
  const u = new URL(url);
  if (u.hostname === "claude.ai" && !u.hash) u.hash = "no_universal_links";
  return u.href;
}

function realDay(v: unknown): v is string {
  if (typeof v !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return false;
  const t = Date.parse(`${v}T00:00:00Z`);
  return !Number.isNaN(t) && new Date(t).toISOString().startsWith(v);
}

function parseCard(x: unknown, now: number): Card | null {
  if (!x || typeof x !== "object") return null;
  const c = x as Record<string, unknown>;
  const id = line(c.id);
  const title = line(c.title);
  const url = safeUrl(c.url);
  const at = typeof c.updatedAt === "string" && c.updatedAt.length < 60 ? Date.parse(c.updatedAt) : NaN;
  if (!id || !title || !url || (c.area !== "personal" && c.area !== "work") || typeof c.urgent !== "boolean") return null;
  if (Number.isNaN(at) || at > now + DAY) return null; // a date in the future would never look out of date
  return {
    id,
    area: c.area,
    title,
    detail: line(c.detail),
    value: line(c.value) || undefined,
    tone: c.tone === "good" || c.tone === "bad" ? c.tone : undefined,
    urgent: c.urgent,
    due: realDay(c.due) ? c.due : undefined,
    url,
    updatedAt: new Date(at).toISOString(),
  };
}

/** Most urgent first: soonest due date, undated last, then everything else in the order it came. */
const order = (a: Card, b: Card) => Number(b.urgent) - Number(a.urgent) || (a.urgent ? (a.due ?? "9999").localeCompare(b.due ?? "9999") : 0);

export function parseCards(list: unknown[], now = Date.now()): Card[] {
  const seen = new Set<string>();
  const good: Card[] = [];
  for (const x of list.slice(0, 500)) {
    const c = parseCard(x, now);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    good.push(c);
  }
  return good.sort(order).slice(0, MAX_CARDS);
}

/** "as of Mon" once a card is over 36 hours old, otherwise nothing. */
export function asOf(c: Card, now = Date.now(), timeZone?: string): string {
  const age = now - Date.parse(c.updatedAt);
  if (age <= 1.5 * DAY) return "";
  return `as of ${new Date(c.updatedAt).toLocaleDateString("en-US", { timeZone, ...(age < 6 * DAY ? { weekday: "short" } : { month: "short", day: "numeric" }) })}`;
}

export function dueLabel(due: string, today: string): string {
  if (due < today) return "Overdue";
  if (due === today) return "Due today";
  const days = Math.round((Date.parse(due) - Date.parse(today)) / DAY);
  if (days === 1) return "Due tomorrow";
  return `Due ${new Date(`${due}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", ...(days < 7 ? { weekday: "short" } : { month: "short", day: "numeric" }) })}`;
}
