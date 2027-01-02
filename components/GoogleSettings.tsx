"use client";
import { useCallback, useEffect, useState } from "react";
import { passcode } from "@/lib/brain";

interface Status {
  configured: boolean;
  redirectUri: string;
  accounts: { email: string; calendar: boolean; addEvents: boolean; gmail: boolean; openMail: boolean }[];
}

export function GoogleSettings({ onChange }: { onChange: () => void }) {
  const [s, setS] = useState<Status | null>(null);
  const [err, setErr] = useState("");

  const call = useCallback(async (path: string, method: string, body?: unknown) => {
    const r = await fetch(path, { method, headers: { "x-sb-passcode": await passcode(), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    if (!r.ok) throw new Error(j.error);
    return j;
  }, []);
  const load = useCallback(async () => {
    if (await passcode()) setS(await call("/api/google", "GET"));
  }, [call]);
  useEffect(() => {
    load().catch(() => {});
  }, [load]);

  const act = (fn: () => Promise<void>) => () => {
    setErr("");
    fn().catch((e) => setErr(e instanceof TypeError ? "You're offline." : e.message));
  };

  return (
    <section className="card form">
      <h3>Google</h3>
      <p className="muted small">
        SB adds to your calendar only when you tap Add or Hold, and can&apos;t send email. The AI gets your schedule and short previews of this week&apos;s inbox. With whole emails on, Ask can also search that account and open an email to answer you. It doesn&apos;t keep them.
      </p>
      {s?.accounts.map((a) => (
        <div key={a.email} className="google-account">
        <div className="row-between">
          <span>
            {a.email}
            {a.calendar && !a.addEvents && <span className="small muted"> · connect again to let SB add events</span>}
            {(!a.calendar || !a.gmail) && <span className="small danger"> · no access to {[!a.calendar && "Calendar", !a.gmail && "Gmail"].filter(Boolean).join(" or ")}; connect again and tick every box</span>}
          </span>
          <button
            className="ghost"
            onClick={act(async () => {
              if (!confirm(`Disconnect ${a.email}?`)) return;
              await call("/api/google", "DELETE", { email: a.email });
              await load();
              onChange();
            })}
            type="button"
          >
            Disconnect
          </button>
        </div>
        {a.gmail && (
          <label className="switch">
            <span className="grow">Open whole emails</span>
            <input
              type="checkbox"
              role="switch"
              checked={a.openMail}
              aria-label={`Open whole emails of ${a.email}`}
              onChange={act(async () => {
                await call("/api/google", "PATCH", { email: a.email, openMail: !a.openMail });
                await load();
              })}
            />
          </label>
        )}
        </div>
      ))}
      {s && !s.configured && (
        <p className="small">
          Not set up on the server yet. Add <code>GOOGLE_CLIENT_ID</code> and <code>GOOGLE_CLIENT_SECRET</code> in Vercel. Redirect address: <code>{s.redirectUri}</code>
        </p>
      )}
      <button
        className="primary"
        disabled={!s?.configured}
        onClick={act(async () => {
          location.href = (await call("/api/google/start", "POST")).url;
        })}
        type="button"
      >
        {s?.accounts.length ? "Connect Google again, or another account" : "Connect Google"}
      </button>
      {err && <div className="small danger">{err}</div>}
    </section>
  );
}
