import { decrypt, encrypt } from "./server-crypto";
import { query, same, sign } from "./server-db";
import { scrubSecrets } from "./secrets";
import { saysOff, type GoogleEmail, type GoogleEvent, type GoogleFeed } from "./google";

// Gmail and Drive are read-only, except that drive.file reaches files SB made itself.
// SB adds events to the user's own calendar when they tap Add, and takes back only those.
const CAL = "https://www.googleapis.com/auth/calendar.readonly";
const CAL_ADD = "https://www.googleapis.com/auth/calendar.events.owned";
export const MAIL = "https://www.googleapis.com/auth/gmail.readonly";
export const DRIVE_READ = "https://www.googleapis.com/auth/drive.readonly";
export const DRIVE_MAKE = "https://www.googleapis.com/auth/drive.file";
const SCOPES = ["openid", "email", CAL, CAL_ADD, MAIL, DRIVE_READ, DRIVE_MAKE];

// SB_GOOGLE_MOCK points all Google calls at a local stand-in during tests.
const MOCK = process.env.SB_GOOGLE_MOCK;
const OAUTH = MOCK ?? "https://oauth2.googleapis.com";
const CALENDAR_API = `${MOCK ?? "https://www.googleapis.com"}/calendar/v3`;
export const GMAIL_API = `${MOCK ?? "https://gmail.googleapis.com"}/gmail/v1/users/me`;

const ID = process.env.GOOGLE_CLIENT_ID?.trim() ?? "";
const CLIENT_SECRET = process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "";
export const googleConfigured = Boolean(ID && CLIENT_SECRET);

export function appOrigin(req: Request): string {
  const host = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  return host ? `https://${host}` : new URL(req.url).origin.replace("0.0.0.0", "localhost");
}
export const redirectUri = (req: Request) => `${appOrigin(req)}/api/google/callback`;

/** The state proves the reply belongs to a sign-in this browser started in the last 10 minutes. */
export function makeState(nonce: string): string {
  const exp = String(Date.now() + 10 * 60000);
  return `${exp}.${sign("google-state", `${nonce}.${exp}`).toString("hex")}`;
}
export function checkState(state: string, nonce: string): boolean {
  const [exp, mac] = state.split(".");
  return Boolean(nonce && mac) && Number(exp) > Date.now() && same(mac, sign("google-state", `${nonce}.${exp}`).toString("hex"));
}

export function authUrl(req: Request, state: string): string {
  const p = new URLSearchParams({
    client_id: ID,
    redirect_uri: redirectUri(req),
    response_type: "code",
    scope: SCOPES.join(" "),
    access_type: "offline",
    prompt: "consent select_account",
    state,
  });
  return `https://accounts.google.com/o/oauth2/v2/auth?${p}`;
}

interface TokenReply {
  access_token: string;
  expires_in: number;
  refresh_token?: string;
  scope?: string;
  id_token?: string;
  error?: string;
}
async function token(params: Record<string, string>): Promise<TokenReply> {
  const res = await fetch(`${OAUTH}/token`, {
    method: "POST",
    body: new URLSearchParams({ client_id: ID, client_secret: CLIENT_SECRET, ...params }),
    cache: "no-store",
  });
  const data = (await res.json().catch(() => ({}))) as TokenReply;
  if (!res.ok) throw new Error(data.error === "invalid_grant" ? "RECONNECT" : `Google sign-in failed (${data.error ?? res.status})`);
  return data;
}

interface Saved {
  refresh: string;
  scope: string;
  openMail?: boolean; // may Ask open whole emails? Unset until the user chooses
}
export type Account = Saved & { email: string };
const recordKey = (email: string) => `google:${email}`;

export async function connect(req: Request, code: string): Promise<{ email: string; missing: boolean }> {
  const t = await token({ code, grant_type: "authorization_code", redirect_uri: redirectUri(req) });
  // Received directly from Google over HTTPS, so its contents can be trusted without a signature check.
  const claims = JSON.parse(Buffer.from(t.id_token!.split(".")[1], "base64url").toString()) as { email: string };
  const email = claims.email.toLowerCase();
  if (!t.refresh_token) throw new Error("Google did not grant lasting access.");
  const before = (await accounts()).find((a) => a.email === email); // connecting again keeps the choice
  const saved: Saved = { refresh: t.refresh_token, scope: t.scope ?? "", openMail: before?.openMail };
  await store(email, saved);
  access.delete(email);
  return { email, missing: !(saved.scope.includes(CAL) && saved.scope.includes(MAIL)) };
}

async function store(email: string, saved: Saved) {
  await query(
    "insert into sb.google_accounts (email, payload) values ($1, $2) on conflict (email) do update set payload = excluded.payload",
    [email, encrypt(JSON.stringify(saved), recordKey(email))],
  );
}
export async function accounts(): Promise<Account[]> {
  const rows = await query<{ email: string; payload: string }>("select email, payload from sb.google_accounts order by added_at");
  return rows.map((r) => ({ email: r.email, ...(JSON.parse(decrypt(r.payload, recordKey(r.email))) as Saved) }));
}

export async function listAccounts() {
  return (await accounts()).map((a) => ({ email: a.email, calendar: a.scope.includes(CAL), addEvents: a.scope.includes(CAL_ADD), gmail: a.scope.includes(MAIL), openMail: opensMail(a) }));
}
/** On from the start for a personal Gmail address. An address with its own domain may belong to a company, so the user turns that on. */
export const opensMail = (a: Account) => a.openMail ?? /@(gmail|googlemail)\.com$/.test(a.email);
export async function setOpensMail(email: string, openMail: boolean) {
  const a = (await accounts()).find((x) => x.email === email);
  if (a) await store(email, { refresh: a.refresh, scope: a.scope, openMail });
}

export async function disconnect(email: string) {
  const acc = (await accounts()).find((a) => a.email === email);
  if (!acc) return;
  await query("delete from sb.google_accounts where email = $1", [email]);
  access.delete(email);
  await fetch(`${OAUTH}/revoke`, { method: "POST", body: new URLSearchParams({ token: acc.refresh }) }).catch(() => {});
}

const access = new Map<string, { token: string; until: number; refresh: string }>();
export async function accessToken(a: Account): Promise<string> {
  const hit = access.get(a.email);
  // A token from before the user connected again lacks the new permissions.
  if (hit && hit.refresh === a.refresh && hit.until > Date.now()) return hit.token;
  const t = await token({ grant_type: "refresh_token", refresh_token: a.refresh });
  access.set(a.email, { token: t.access_token, until: Date.now() + (t.expires_in - 120) * 1000, refresh: a.refresh });
  return t.access_token;
}

export async function get<T>(url: string, tok: string): Promise<T> {
  const res = await fetch(url, { headers: { authorization: `Bearer ${tok}` }, cache: "no-store" });
  if (!res.ok) {
    const e = await res.json().catch(() => null);
    throw new Error(e?.error?.message ?? `Google returned ${res.status}`);
  }
  return res.json();
}

interface RawEvent {
  id: string;
  iCalUID?: string;
  status?: string;
  eventType?: string;
  own?: boolean; // from the user's main calendar
  summary?: string;
  location?: string;
  htmlLink?: string;
  start?: { date?: string; dateTime?: string };
  end?: { date?: string; dateTime?: string };
  attendees?: { self?: boolean; responseStatus?: string; displayName?: string; email?: string }[];
}

async function events(email: string, tok: string, from: Date, to: Date): Promise<GoogleEvent[]> {
  const { items: cals = [] } = await get<{ items?: { id: string; selected?: boolean; primary?: boolean }[] }>(`${CALENDAR_API}/users/me/calendarList?maxResults=100`, tok);
  const shown = cals.filter((c) => c.primary || c.selected).slice(0, 10);
  const lists = await Promise.all(
    shown.map(async (c) => {
      const p = new URLSearchParams({ timeMin: from.toISOString(), timeMax: to.toISOString(), singleEvents: "true", orderBy: "startTime", maxResults: "250" });
      return (await get<{ items?: RawEvent[] }>(`${CALENDAR_API}/calendars/${encodeURIComponent(c.id)}/events?${p}`, tok)).items?.map((e) => ({ ...e, own: !!c.primary })) ?? [];
    }),
  );
  return lists
    .flat()
    // Google lists "working from home" as an event; it isn't something to do.
    .filter((e) => e.status !== "cancelled" && e.eventType !== "workingLocation" && !e.attendees?.some((a) => a.self && a.responseStatus === "declined"))
    .map((e) => ({
      id: `${e.iCalUID ?? e.id}|${e.start?.dateTime ?? e.start?.date}`,
      account: email,
      title: e.summary ?? "(busy)",
      start: e.start?.dateTime ?? e.start?.date ?? "",
      end: e.end?.dateTime ?? e.end?.date ?? "",
      allDay: !e.start?.dateTime,
      location: e.location,
      link: e.htmlLink,
      people: (e.attendees ?? []).filter((a) => !a.self).slice(0, 8).map((a) => a.displayName ?? a.email ?? ""),
      off: (e.eventType === "outOfOffice" && e.own) || saysOff(e.summary ?? "", !!e.own) || undefined,
    }));
}

/** Removes passwords, keys and one-time sign-in codes before anything leaves the server. */
function clean(s: string): string {
  const { text } = scrubSecrets(s);
  return /\b(code|passcode|otp|pin|verification|verify)\b/i.test(text) ? text.replace(/\b\d{3}[- ]?\d{3}\b|\b\d{4,8}\b/g, "[code removed]") : text;
}
const entities: Record<string, string> = { "&amp;": "&", "&lt;": "<", "&gt;": ">", "&quot;": '"', "&#39;": "'", "&nbsp;": " " };
export const unescapeHtml = (s: string) => s.replace(/&(amp|lt|gt|quot|#39|nbsp);/g, (x) => entities[x]).replace(/&#(\d{2,6});/g, (_, n) => (Number(n) < 0x110000 ? String.fromCodePoint(Number(n)) : ""));
export const senderName = (from: string) => from.replace(/\s*<[^>]*>/, "").replace(/^"|"$/g, "") || from;

async function emails(email: string, tok: string): Promise<GoogleEmail[]> {
  const p = new URLSearchParams({ q: "in:inbox category:primary newer_than:7d", maxResults: "25" });
  const { messages = [] } = await get<{ messages?: { id: string }[] }>(`${GMAIL_API}/messages?${p}`, tok);
  const full = await Promise.all(
    messages.map((m) =>
      get<{ id: string; threadId: string; snippet?: string; internalDate: string; labelIds?: string[]; payload: { headers: { name: string; value: string }[] } }>(
        `${GMAIL_API}/messages/${m.id}?format=metadata&metadataHeaders=From&metadataHeaders=Subject`,
        tok,
      ),
    ),
  );
  const seen = new Set<string>(); // newest message of each conversation only
  return full
    .filter((m) => !seen.has(m.threadId) && seen.add(m.threadId))
    .map((m) => {
      const h = (n: string) => m.payload.headers.find((x) => x.name.toLowerCase() === n)?.value ?? "";
      const text = clean(`${h("subject") || "(no subject)"}\n${unescapeHtml(m.snippet ?? "")}`);
      const cut = text.indexOf("\n");
      return {
        id: m.id,
        account: email,
        from: senderName(h("from")),
        subject: text.slice(0, cut),
        snippet: text.slice(cut + 1),
        at: Number(m.internalDate),
        unread: m.labelIds?.includes("UNREAD") ?? false,
        link: `https://mail.google.com/mail/?authuser=${encodeURIComponent(email)}#all/${m.threadId}`,
      };
    });
}

export interface Sent {
  account: string;
  thread: string;
  to: string;
  subject: string;
  at: number; // when the user last wrote
  replied: { from: string; at: number } | null; // someone wrote back after that
}
/** Who the user wrote to in the last two weeks, and whether they wrote back. Never reads what the emails say. */
export async function sentMail(): Promise<{ list: Sent[]; failed: boolean }> {
  let failed = false;
  const lists = await Promise.all(
    (await accounts())
      .filter((a) => a.scope.includes(MAIL))
      .map(async (a) => {
        try {
          const tok = await accessToken(a);
          const p = new URLSearchParams({ q: "in:sent newer_than:14d", maxResults: "60" });
          const { messages = [] } = await get<{ messages?: { threadId: string }[] }>(`${GMAIL_API}/messages?${p}`, tok);
          const threads = [...new Set(messages.map((m) => m.threadId))].slice(0, 30);
          const out: Sent[] = [];
          for (let i = 0; i < threads.length; i += 10) {
            const part = await Promise.all(threads.slice(i, i + 10).map((t) => conversation(a.email, t, tok)));
            out.push(...part.filter((x) => x !== null));
          }
          return out;
        } catch {
          failed = true;
          return [];
        }
      }),
  );
  return { list: lists.flat().sort((a, b) => b.at - a.at), failed };
}
async function conversation(account: string, thread: string, tok: string): Promise<Sent | null> {
  const headers = ["From", "To", "Subject"].map((h) => `metadataHeaders=${h}`).join("&");
  const { messages = [] } = await get<{ messages?: { internalDate: string; labelIds?: string[]; payload: { headers: { name: string; value: string }[] } }[] }>(`${GMAIL_API}/threads/${thread}?format=metadata&${headers}`, tok);
  const all = messages.filter((m) => !m.labelIds?.includes("DRAFT")).map((m) => ({ mine: !!m.labelIds?.includes("SENT"), at: Number(m.internalDate), h: (n: string) => m.payload.headers.find((x) => x.name.toLowerCase() === n)?.value ?? "" }));
  const last = all.filter((m) => m.mine).sort((a, b) => b.at - a.at)[0];
  if (!last) return null;
  const to = last.h("to").match(/(?:"[^"]*"|[^,"])+/g)?.map((x) => x.trim()).filter((x) => x && !x.toLowerCase().includes(account)) ?? [];
  if (!to.length) return null; // a note to self
  const reply = all.filter((m) => !m.mine && m.at > last.at).sort((a, b) => b.at - a.at)[0];
  return { account, thread, to: to.slice(0, 3).map(senderName).join(", "), subject: clean(last.h("subject") || "(no subject)"), at: last.at, replied: reply ? { from: senderName(reply.h("from")), at: reply.at } : null };
}

export async function feed(from: Date): Promise<GoogleFeed> {
  const to = new Date(from.getTime() + 14 * 86400000);
  const out: GoogleFeed = { at: Date.now(), accounts: [], events: [], emails: [], errors: [] };
  await Promise.all(
    (await accounts()).map(async (a) => {
      out.accounts.push(a.email);
      const fail = (what: string) => (e: Error) => {
        out.errors.push(`${a.email}: ${e.message === "RECONNECT" ? "Google signed SB out. Connect it again in Settings." : `${what}: ${e.message}`}`);
        return [];
      };
      let tok: string;
      try {
        tok = await accessToken(a);
      } catch (e) {
        fail("sign-in")(e as Error);
        return;
      }
      const [ev, em] = await Promise.all([
        a.scope.includes(CAL) ? events(a.email, tok, from, to).catch(fail("Calendar")) : [],
        a.scope.includes(MAIL) ? emails(a.email, tok).catch(fail("Gmail")) : [],
      ]);
      out.events.push(...ev);
      out.emails.push(...em);
    }),
  );
  // The same meeting often sits on several calendars.
  const off = new Set(out.events.filter((e) => e.off).map((e) => e.id));
  for (const e of out.events) if (off.has(e.id)) e.off = true;
  out.events = [...new Map(out.events.map((e) => [e.id, e])).values()].sort((a, b) => Date.parse(a.start) - Date.parse(b.start));
  out.emails.sort((a, b) => b.at - a.at);
  return out;
}

export async function day(from: Date, to: Date) {
  const out = { events: [] as GoogleEvent[], accounts: [] as string[], failed: [] as string[], canAdd: [] as string[] };
  await Promise.all(
    (await accounts())
      .filter((a) => a.scope.includes(CAL))
      .map(async (a) => {
        try {
          out.events.push(...(await events(a.email, await accessToken(a), from, to)));
          out.accounts.push(a.email);
          if (a.scope.includes(CAL_ADD)) out.canAdd.push(a.email);
        } catch {
          out.failed.push(a.email);
        }
      }),
  );
  out.events = [...new Map(out.events.map((e) => [e.id, e])).values()];
  return out;
}

export interface NewEvent {
  account: string;
  key: string;
  title: string;
  date: string;
  time: string | null;
  minutes: number;
  location: string;
  details: string;
  timezone: string;
}
/** SB names its own events, so a retry can't add one twice and Undo can't reach anything else. */
const eventId = (account: string, key: string) => `sb${sign("calendar-event", `${account}|${key}`).toString("hex").slice(0, 40)}`;

async function calendarCall(account: string, method: string, path: string, body?: unknown): Promise<number> {
  const a = (await accounts()).find((x) => x.email === account);
  if (!a?.scope.includes(CAL_ADD)) throw new Error("SB isn't allowed to add to that calendar yet.");
  const res = await fetch(`${CALENDAR_API}/calendars/primary/events${path}`, {
    method,
    headers: { authorization: `Bearer ${await accessToken(a)}`, "content-type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
    cache: "no-store",
  });
  if (res.ok || [404, 409, 410].includes(res.status)) return res.status;
  const e = await res.json().catch(() => null);
  throw new Error(e?.error?.message ?? `Google returned ${res.status}`);
}

export async function addEvent(e: NewEvent) {
  // The clock time where the user is. Google applies the time zone.
  const plus = (ms: number) => new Date(Date.parse(`${e.date}T${e.time ?? "00:00"}:00Z`) + ms).toISOString();
  const status = await calendarCall(e.account, "POST", "?sendUpdates=none", {
    id: eventId(e.account, e.key),
    summary: e.title,
    location: e.location || undefined,
    description: scrubSecrets(e.details).text || undefined,
    start: e.time ? { dateTime: plus(0).slice(0, 19), timeZone: e.timezone } : { date: e.date },
    end: e.time ? { dateTime: plus(e.minutes * 60000).slice(0, 19), timeZone: e.timezone } : { date: plus(86400000).slice(0, 10) },
  });
  if (status === 404 || status === 410) throw new Error("Google can't find that calendar.");
}
export async function removeEvent(account: string, key: string) {
  await calendarCall(account, "DELETE", `/${eventId(account, key)}?sendUpdates=none`);
}
