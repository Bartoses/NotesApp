"use client";
import { useEffect, useState } from "react";
import { passcode } from "@/lib/brain";

/** Shows the pairing code for the pages mailbox. Nothing at all while the feature is off. */
export function PagesSettings({ onMsg }: { onMsg: (m: string) => void }) {
  const [code, setCode] = useState("");
  useEffect(() => {
    (async () => {
      const r = await fetch("/api/cards/pairing", { headers: { "x-sb-passcode": await passcode() } });
      if (r.ok) setCode((await r.json()).code ?? "");
    })().catch(() => {});
  }, []);
  if (!code) return null;
  return (
    <section className="card form">
      <h3>My pages</h3>
      <p className="muted small">Give this pairing code to the chat that writes your page cards. It can&apos;t be used to read anything.</p>
      <code className="block">{code}</code>
      <button onClick={() => navigator.clipboard.writeText(code).then(() => onMsg("Pairing code copied."), () => onMsg("Couldn't copy. Press and hold the code instead."))} type="button">
        Copy
      </button>
    </section>
  );
}
