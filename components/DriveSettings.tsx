"use client";
import { useEffect, useState } from "react";
import { passcode } from "@/lib/brain";

/** Whether SB can reach Drive, for each connected account. */
export function DriveSettings() {
  const [list, setList] = useState<{ email: string; on: boolean }[]>([]);
  useEffect(() => {
    (async () => {
      const code = await passcode();
      const r = code ? await fetch("/api/drive", { headers: { "x-sb-passcode": code } }) : null;
      if (r?.ok) setList((await r.json()).accounts);
    })().catch(() => {});
  }, []);
  if (!list.length) return null;
  return (
    <section className="card form drive">
      <h3>Google Drive</h3>
      <p className="muted small">Ask can read any file in your Drive to answer a question. What it reads goes to the AI and isn&apos;t kept. It can write new documents, but only saves one when you tap Save.</p>
      {list.map((a) => (
        <div key={a.email}>
          {list.length > 1 && <span className="muted small drive-who">{a.email}</span>}
          {a.on ? "Connected" : "Not connected. Use the button above and tick the Drive boxes."}
        </div>
      ))}
    </section>
  );
}
