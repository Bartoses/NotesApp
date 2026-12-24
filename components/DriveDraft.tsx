"use client";
import { useState } from "react";
import { passcode } from "@/lib/brain";
import type { DriveDraft as Draft, DriveFile } from "@/lib/drive";
import { RichText } from "./RichText";

/** A document SB wrote, shown in full. It goes to Drive only when the user taps Save. */
export function DriveDraft({ draft, onSaved }: { draft: Draft; onSaved: (f: DriveFile) => void }) {
  const [saved, setSaved] = useState<DriveFile | null>(null);
  const [gone, setGone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  if (gone) return null;
  async function save() {
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/drive/save", { method: "POST", headers: { "x-sb-passcode": await passcode(), "content-type": "application/json" }, body: JSON.stringify(draft) });
      const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
      if (!r.ok) throw new Error(j.error);
      setSaved(j);
      onSaved(j);
    } catch (e) {
      setErr(e instanceof TypeError ? "You're offline. Nothing was saved." : e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="draft">
      <b>{draft.title}</b>
      <span className="muted small">{saved ? "Saved in Google Drive" : draft.replace ? `Replaces the text of "${draft.replace.name}"` : `New Google Doc in the SB folder of ${draft.account}`}</span>
      {!saved && (
        <div className="draft-body" tabIndex={0}>
          <RichText text={draft.body} />
        </div>
      )}
      {err && <div className="small danger">{err}</div>}
      <div className="drive-actions">
        {saved ? (
          <a className="link" href={saved.link} target="_blank" rel="noopener noreferrer">
            Open it
          </a>
        ) : (
          <>
            <button className="primary" disabled={busy} onClick={save} type="button">
              {busy ? "Saving…" : draft.replace ? "Save changes" : "Save to Drive"}
            </button>
            <button className="ghost" disabled={busy} onClick={() => setGone(true)} type="button">
              Discard
            </button>
          </>
        )}
      </div>
    </div>
  );
}
