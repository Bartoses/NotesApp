"use client";
import { useCallback, useEffect, useState } from "react";
import { passcode } from "@/lib/brain";

interface Folder {
  id: string;
  name: string;
}
interface Account {
  email: string;
  on: boolean;
  folders: Folder[];
}

async function call(path: string, method = "GET", body?: unknown) {
  const r = await fetch(path, { method, headers: { "x-sb-passcode": await passcode(), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
  if (!r.ok) throw new Error(j.error);
  return j;
}
const said = (e: unknown) => (e instanceof TypeError ? "You're offline." : e instanceof Error ? e.message : String(e));

/** Which Drive folders SB may read, for each connected account. */
export function DriveSettings() {
  const [list, setList] = useState<Account[]>([]);
  const [open, setOpen] = useState<string | null>(null);
  const load = useCallback(async () => {
    if (await passcode()) setList((await call("/api/drive")).accounts);
  }, []);
  useEffect(() => {
    load().catch(() => {});
  }, [load]);
  if (!list.length) return null;
  return (
    <section className="card form drive">
      <h3>Google Drive</h3>
      <p className="muted small">
        Ask can read files in the folders you choose, and files you link in a note. What it reads goes to the AI to answer you and isn&apos;t kept. It can write new documents, but only saves one when you tap Save.
      </p>
      {list.map((a) =>
        open === a.email ? (
          <Picker key={a.email} account={a} onDone={() => (setOpen(null), void load().catch(() => {}))} />
        ) : (
          <div key={a.email} className="row-between">
            <span>
              {list.length > 1 && <span className="muted small drive-who">{a.email}</span>}
              {!a.on ? "Not connected. Use the button above and tick the Drive boxes." : a.folders.length ? a.folders.map((f) => f.name).join(", ") : "No folders chosen yet."}
            </span>
            {a.on && (
              <button className={a.folders.length ? "ghost" : "primary"} onClick={() => setOpen(a.email)} type="button">
                {a.folders.length ? "Change" : "Choose folders"}
              </button>
            )}
          </div>
        ),
      )}
    </section>
  );
}

function Picker({ account, onDone }: { account: Account; onDone: () => void }) {
  const [picked, setPicked] = useState(account.folders);
  const [found, setFound] = useState<Folder[] | null>(null);
  const [name, setName] = useState("");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let live = true;
    const t = setTimeout(
      () =>
        call(`/api/drive/folders?${new URLSearchParams({ email: account.email, name })}`)
          .then((r) => live && (setFound(r.folders), setErr("")))
          .catch((e) => live && setErr(said(e))),
      name ? 350 : 0,
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [account.email, name]);
  const has = (f: Folder) => picked.some((p) => p.id === f.id);
  const shown = [...picked, ...(found ?? []).filter((f) => !has(f))];
  return (
    <div className="form">
      <input type="search" value={name} onChange={(e) => setName(e.target.value)} placeholder="Find a folder by name" aria-label="Find a folder by name" />
      <div className="drive-list">
        {shown.map((f) => (
          <label key={f.id} className="switch">
            <input type="checkbox" checked={has(f)} onChange={() => setPicked(has(f) ? picked.filter((p) => p.id !== f.id) : [...picked, f])} />
            <span>{f.name}</span>
          </label>
        ))}
        {!found && !err && <p className="muted small">Loading…</p>}
        {found && !found.length && <p className="muted small">No folders found.</p>}
      </div>
      <p className="muted small">Folders inside a chosen folder are included.</p>
      {err && <div className="small danger">{err}</div>}
      <div className="drive-actions">
        <button
          className="primary"
          disabled={busy}
          onClick={() => {
            setBusy(true);
            call("/api/drive", "PUT", { email: account.email, folders: picked })
              .then(onDone)
              .catch((e) => (setErr(said(e)), setBusy(false)));
          }}
          type="button"
        >
          Save {picked.length === 1 ? "1 folder" : `${picked.length} folders`}
        </button>
        <button className="ghost" onClick={onDone} type="button">
          Cancel
        </button>
      </div>
    </div>
  );
}
