"use client";
import { useCallback, useEffect, useState } from "react";
import { passcode } from "@/lib/brain";

interface Status {
  configured: boolean;
  redirectUri: string;
  accounts: { email: string; calendar: boolean; gmail: boolean }[];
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
        Calendar and Gmail are read-only: SB can see your schedule and the last week of your main inbox, but can&apos;t change or send anything. Event details and short email previews are sent to the AI when you use Ask.
      </p>
      {s?.accounts.map((a) => (
        <div key={a.email} className="row-between">
          <span>
            {a.email}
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
