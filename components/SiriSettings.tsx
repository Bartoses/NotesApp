"use client";
import { useEffect, useState } from "react";
import { passcode } from "@/lib/brain";
import { deviceId } from "@/lib/db";

/** Makes the add-only key and walks through building the iPhone shortcut. */
export function SiriSettings({ onMsg }: { onMsg: (m: string) => void }) {
  const [active, setActive] = useState(false);
  const [key, setKey] = useState("");
  const [url, setUrl] = useState("");

  async function call(method: string, body?: unknown) {
    const r = await fetch("/api/capture-key", { method, headers: { "x-sb-passcode": await passcode(), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    if (!r.ok) throw new Error(j.error);
    return j;
  }
  useEffect(() => {
    setUrl(`${location.origin}/api/capture`);
    call("GET").then((j) => setActive(j.active), () => {});
  }, []);

  const run = (fn: () => Promise<void>) => () => fn().catch((e) => onMsg(e instanceof TypeError ? "You're offline." : e.message));
  const create = run(async () => {
    if (active && !confirm("Make a new key? Your current shortcut stops working until you paste in the new one.")) return;
    const j = await call("POST", { device: await deviceId(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
    setKey(j.key);
    setActive(true);
  });
  const remove = run(async () => {
    if (!confirm("Turn off Siri notes? The shortcut stops working.")) return;
    await call("DELETE");
    setKey("");
    setActive(false);
  });
  const copy = (label: string, text: string) => (
    <button onClick={() => navigator.clipboard.writeText(text).then(() => onMsg(`${label} copied.`), () => onMsg("Couldn't copy. Press and hold the text instead."))} type="button">
      Copy {label.toLowerCase()}
    </button>
  );

  return (
    <section className="card form">
      <h3>Siri notes</h3>
      <p className="muted small">Say &ldquo;Hey Siri, SB note&rdquo; and talk. SB saves and sorts it without you opening the app. It needs a signal; without one, use the mic in SB.</p>
      {!key && (
        <div className="row wrap">
          <button className={active ? "" : "primary"} onClick={create} type="button">
            {active ? "Make a new key" : "Set up Siri notes"}
          </button>
          {active && (
            <button className="ghost" onClick={remove} type="button">
              Turn off
            </button>
          )}
        </div>
      )}
      {key && (
        <>
          <p className="small">
            Do this on your iPhone. <b>The key is shown only once</b> and can only add notes, never read them.
          </p>
          <ol className="steps">
            <li>
              Open the <b>Shortcuts</b> app, tap <b>+</b>, and name it <b>SB note</b>.
            </li>
            <li>
              Add the action <b>Dictate Text</b>.
            </li>
            <li>
              Add <b>Get Contents of URL</b> and paste this address:
              <code className="block">{url}</code>
              {copy("Address", url)}
            </li>
            <li>
              Open that action&apos;s options. Set <b>Method</b> to <b>POST</b>. Under <b>Headers</b>, add the key <b>Authorization</b> with this value:
              <code className="block">Bearer {key}</code>
              {copy("Value", `Bearer ${key}`)}
            </li>
            <li>
              Set <b>Request Body</b> to <b>JSON</b>. Add a <b>Text</b> field named <b>text</b>, and choose <b>Dictated Text</b> as its value.
            </li>
            <li>
              Add <b>Show Result</b>, so Siri confirms it.
            </li>
            <li>Tap play once, and allow the microphone and the connection to SB.</li>
          </ol>
          <button className="primary" onClick={() => setKey("")} type="button">
            Done
          </button>
        </>
      )}
    </section>
  );
}
