// Detects credentials in note text and removes them before anything is stored
// or sent to the AI. Better to over-redact than to keep a live key in a note.

interface Rule {
  label: string;
  re: RegExp;
}

const RULES: Rule[] = [
  { label: "Anthropic key", re: /sk-ant-[A-Za-z0-9_\-]{20,}/g },
  { label: "OpenAI key", re: /sk-(?:proj-)?[A-Za-z0-9_\-]{20,}/g },
  { label: "GitHub token", re: /github_pat_[A-Za-z0-9_]{20,}/g },
  { label: "GitHub token", re: /gh[pousr]_[A-Za-z0-9]{30,}/g },
  { label: "Vercel token", re: /vc[pk]_[A-Za-z0-9]{20,}/g },
  { label: "Airtable token", re: /pat[A-Za-z0-9]{10,}\.[a-f0-9]{40,}/g },
  { label: "Slack token", re: /xox[abprs]-[A-Za-z0-9\-]{10,}/g },
  { label: "AWS key", re: /AKIA[0-9A-Z]{16}/g },
  { label: "Google API key", re: /AIza[0-9A-Za-z_\-]{30,}/g },
  { label: "Stripe key", re: /(?:sk|rk)_(?:live|test)_[A-Za-z0-9]{16,}/g },
  { label: "API key", re: /\bapi_[A-Za-z0-9]{10,}[.\-_][A-Za-z0-9.\-_]{10,}/g },
  { label: "Private key", re: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g },
  // "API Key: xxxx", "password = xxxx", "token: xxxx", "secret: xxxx"
  {
    label: "Labelled secret",
    re: /((?:api[ _-]?key|secret|password|passwd|token|client[ _-]?secret)\s*[:=]\s*)(\S{6,})/gi,
  },
];

// A long run of mixed letters+digits with no spaces that looks random.
// URLs are matched first so document links are left alone.
const ENTROPY_RE = /https?:\/\/\S+|\b[A-Za-z0-9_\-]{24,}\b/g;

function looksRandom(s: string): boolean {
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(s)) return false; // UUIDs are IDs, keep
  const hasLower = /[a-z]/.test(s);
  const hasUpper = /[A-Z]/.test(s);
  const hasDigit = /[0-9]/.test(s);
  if (!(hasDigit && (hasLower || hasUpper))) return false;
  if (!(hasLower && hasUpper) && s.length < 32) return false;
  const counts = new Map<string, number>();
  for (const c of s) counts.set(c, (counts.get(c) ?? 0) + 1);
  let h = 0;
  for (const n of counts.values()) {
    const p = n / s.length;
    h -= p * Math.log2(p);
  }
  return h > 3.6;
}

export interface ScrubResult {
  text: string;
  removed: { label: string }[];
}

export function scrubSecrets(input: string): ScrubResult {
  const removed: { label: string }[] = [];
  let text = input;
  for (const rule of RULES) {
    text = text.replace(rule.re, (...m: string[]) => {
      removed.push({ label: rule.label });
      if (rule.label === "Labelled secret") return `${m[1]}[secret removed]`;
      return `[${rule.label} removed]`;
    });
  }
  // Lines that are only a long random token (keys pasted on their own line).
  text = text.replace(ENTROPY_RE, (tok) => {
    if (tok.startsWith("http") || !looksRandom(tok)) return tok;
    removed.push({ label: "Possible key" });
    return "[possible key removed]";
  });
  // A line holding nothing but one short random-looking token (passwords).
  text = text.replace(/^[ \t]*([A-Za-z0-9!@#$%^&*_\-]{12,40})[ \t]*$/gm, (line, tok: string) => {
    const mixed = /[a-z]/.test(tok) && /[A-Z]/.test(tok) && /[0-9]/.test(tok);
    // Random strings switch between lower/upper/digits constantly; "Q1Planning2027" doesn't.
    const runs = tok.match(/[a-z]+|[A-Z]+|[0-9]+|[^A-Za-z0-9]+/g)?.length ?? 0;
    if (!mixed || runs < 7) return line;
    removed.push({ label: "Possible password" });
    return "[possible password removed]";
  });
  return { text, removed };
}
