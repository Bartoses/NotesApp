"use client";
import { useEffect, useRef, useState } from "react";
import { passcode } from "@/lib/brain";

/** Makes the read-only key that lets Cursor read work notes. */
export function WorkSettings({ onMsg, show }: { onMsg: (m: string) => void; show: boolean }) {
  const [state, setState] = useState<{ active: boolean; lastUsed: string | null }>({ active: false, lastUsed: null });
  const [config, setConfig] = useState("");
  const ref = useRef<HTMLElement>(null);

  async function call(method: string) {
    const r = await fetch("/api/work-key", { method, headers: { "x-sb-passcode": await passcode() } });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    if (!r.ok) throw new Error(j.error);
    return j;
  }
  useEffect(() => {
    call("GET").then(setState, () => {});
  }, []);
  useEffect(() => {
    if (show) ref.current?.scrollIntoView({ block: "start" });
  }, [show]);

  const run = (fn: () => Promise<void>) => () => fn().catch((e) => onMsg(e instanceof TypeError ? "You're offline." : e.message));
  const create = run(async () => {
    if (state.active && !confirm("Make a new key? Cursor stops reading your notes until you paste in the new one.")) return;
    const { key } = await call("POST");
    setConfig(JSON.stringify({ mcpServers: { sb: { url: `${location.origin}/api/mcp`, headers: { Authorization: `Bearer ${key}` } } } }, null, 2));
    setState({ active: true, lastUsed: null });
  });
  const remove = run(async () => {
    if (!confirm("Turn off the Cursor connection? It can no longer read your notes.")) return;
    await call("DELETE");
    setConfig("");
    setState({ active: false, lastUsed: null });
  });

  return (
    <section className="card form cursor-settings" ref={ref}>
      <h3>Cursor</h3>
      <p className="muted small">
        Lets Cursor read your <b>work</b> to-dos and notes. It can&apos;t see personal ones or emails, and can&apos;t change anything. What it reads goes to the AI your work uses.
      </p>
      {state.active && !config && <p className="small">{state.lastUsed ? `Last read ${new Date(state.lastUsed).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.` : "On. Not read yet."}</p>}
      {config ? (
        <>
          <ol className="steps">
            <li>
              On your work laptop, open Cursor&apos;s settings and find <b>MCP</b>, then add a global server. It opens a file called <code>~/.cursor/mcp.json</code>.
            </li>
            <li>
              Paste this in. If the file already lists servers, add only the <code>&quot;sb&quot;</code> part next to them.
              <code className="block">{config}</code>
              <button onClick={() => navigator.clipboard.writeText(config).then(() => onMsg("Copied."), () => onMsg("Couldn't copy. Press and hold the text instead."))} type="button">
                Copy
              </button>
            </li>
            <li>
              Ask Cursor: <b>&ldquo;What are my highest priorities in SB?&rdquo;</b>
            </li>
          </ol>
          <p className="small">
            <b>The key is shown only once.</b> Keep it out of project folders, so it never ends up in GitLab.
          </p>
          <button className="primary" onClick={() => setConfig("")} type="button">
            Done
          </button>
        </>
      ) : (
        <div className="row wrap">
          <button className={state.active ? "" : "primary"} onClick={create} type="button">
            {state.active ? "Make a new key" : "Set up Cursor"}
          </button>
          {state.active && (
            <button className="ghost" onClick={remove} type="button">
              Turn off
            </button>
          )}
        </div>
      )}
    </section>
  );
}
