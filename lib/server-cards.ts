import { createHash } from "node:crypto";
import { parseCards, type Card } from "./cards";
import { hasSecret, sign } from "./server-db";

const URL_BASE = process.env.HOME_CARDS_URL?.trim().replace(/\/+$/, "") ?? "";
const ANON_KEY = process.env.HOME_CARDS_ANON_KEY?.trim() ?? "";
/** Off unless everything is set. Without SB_SECRET the read key could be guessed. */
export const cardsConfigured = URL_BASE.startsWith("https://") && Boolean(ANON_KEY) && hasSecret;

// Opens the mailbox. Stays on the server: never sent to a device or logged.
const readKey = () => sign("home-cards-read").toString("hex");

/** Safe to share: it lets the mailbox recognise the read key, but can't be used in its place. */
export const pairingCode = () => createHash("sha256").update(readKey()).digest("hex");

/** Throws when the mailbox can't be read, so devices keep their last good copy. */
export async function fetchCards(): Promise<Card[]> {
  const res = await fetch(`${URL_BASE}/rest/v1/rpc/get_home_cards`, {
    method: "POST",
    headers: { apikey: ANON_KEY, "content-type": "application/json" },
    body: JSON.stringify({ k: readKey() }),
    cache: "no-store",
    redirect: "error", // never pass the key on to another address
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`mailbox answered ${res.status}`);
  // Parse errors quote the reply, so replace them: card text doesn't belong in logs.
  const data: unknown = await res.json().catch((e) => {
    throw e instanceof SyntaxError ? new Error("mailbox sent something unreadable") : e;
  });
  if (!Array.isArray(data)) throw new Error("mailbox sent something other than a list");
  return parseCards(data);
}
