"use client";
import { useEffect, useRef, useState } from "react";
import { passcode } from "@/lib/brain";

const OFF = { active: false, write: false, lastUsed: null };

/** Makes the key that lets Cursor read work notes and, if turned on, change them. */
export function WorkSettings({ onMsg, show }: { onMsg: (m: string) => void; show: boolean }) {
  const [state, setState] = useState<{ active: boolean; write: boolean; lastUsed: string | null }>(OFF);
  const [config, setConfig] = useState("");
  const ref = useRef<HTMLElement>(null);

  async function call(method: string, body?: unknown) {
    const r = await fetch("/api/work-key", { method, headers: { "x-sb-passcode": await passcode() }, body: body ? JSON.stringify(body) : undefined });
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
    if (state.active && !confirm("Make a new key? Cursor stops working with SB until you paste in the new one.")) return;
    const { key } = await call("POST");
    setConfig(JSON.stringify({ mcpServers: { sb: { url: `${location.origin}/api/mcp`, headers: { Authorization: `Bearer ${key}` } } } }, null, 2));
    setState((s) => ({ active: true, write: s.active && s.write, lastUsed: null }));
  });
  const remove = run(async () => {
    if (!confirm("Turn off the Cursor connection? It can no longer reach your notes.")) return;
    await call("DELETE");
    setConfig("");
    setState(OFF);
  });

  return (
    <section className="card form cursor-settings" ref={ref}>
      <h3>Cursor</h3>
      <p className="muted small">
        Lets Cursor read your <b>work</b> to-dos and notes. It can&apos;t see personal ones or emails. What it reads goes to the AI your work uses.
      </p>
      {state.active && !config && <p className="small">{state.lastUsed ? `Last used ${new Date(state.lastUsed).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })}.` : "On. Not used yet."}</p>}
      {state.active && (
        <label className="switch">
          <span className="grow">
            Let Cursor make changes
            <span className="muted small">Add work to-dos and notes, mark to-dos done, change dates and priorities. Never delete. You can undo to-do changes in Review.</span>
          </span>
          <input type="checkbox" role="switch" checked={state.write} aria-label="Let Cursor make changes" onChange={run(async () => setState(await call("PATCH", { write: !state.write })))} />
        </label>
      )}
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
