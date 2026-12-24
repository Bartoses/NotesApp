"use client";
import { useEffect, useRef, useState } from "react";
import { applyTheme, currentTheme, type Theme } from "@/lib/theme";
import { SiriSettings } from "./SiriSettings";
import { BriefSettings } from "./BriefSettings";
import { PagesSettings } from "./PagesSettings";
import { WorkSettings } from "./WorkSettings";
import { DriveSettings } from "./DriveSettings";
import { GoogleSettings } from "./GoogleSettings";
import { createNote } from "@/lib/brain";
import { exportAll, importAll, readBackup, kvGet, kvSet } from "@/lib/db";
import { resetSync } from "@/lib/sync";
import { readFiles, splitPaste, type ImportedNote } from "@/lib/importers";

export function Settings({ reload, onMsg, syncError, onGoogle, toCursor, onAbout }: { toCursor: boolean; onAbout: () => void; reload: () => void; onMsg: (m: string) => void; syncError: string | null; onGoogle: () => void }) {
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<string>("");
  const [theme, setTheme] = useState<Theme>("light");
  useEffect(() => setTheme(currentTheme()), []);
  const [guesses, setGuesses] = useState({ wrongGuesses: 0, locked: false });
  const [ready, setReady] = useState(0);
  const [paste, setPaste] = useState("");
  const [preview, setPreview] = useState<ImportedNote[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const backupRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    kvGet<string>("passcode").then((c) => {
      setCode(c ?? "");
      if (c) fetch("/api/health", { headers: { "x-sb-passcode": c } }).then(async (r) => r.ok && setGuesses(await r.json()), () => {});
    });
  }, []);

  async function saveCode() {
    await kvSet("passcode", code.trim());
    setStatus("Checking…");
    try {
      const r = await fetch("/api/health", { headers: { "x-sb-passcode": code.trim() } });
      const j = await r.json();
      if (!r.ok) setStatus(`✗ ${j.error}`);
      else setStatus(j.ai ? "✓ Connected. AI organizing is on." : "✓ Passcode OK, but the server has no Anthropic API key yet.");
      if (r.ok) {
        setGuesses(j);
        setReady((n) => n + 1);
        reload();
      }
    } catch {
      setStatus("Saved. Couldn't reach the server (offline?).");
    }
  }

  async function doImport(list: ImportedNote[]) {
    let secrets = 0;
    for (const n of list) {
      const { removed } = await createNote(n.body, "apple-notes", n.createdAt, n.title);
      secrets += removed.length;
    }
    setPreview(null);
    setPaste("");
    reload();
    onMsg(`Imported ${list.length} note${list.length === 1 ? "" : "s"}. SB will organize them in the background.${secrets ? ` Removed ${secrets} secrets.` : ""}`);
  }

  async function backup() {
    const data = await exportAll();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = `sb-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
  }

  return (
    <div className="view">
      <h1>Settings</h1>

      <section className="card form">
        <h3>Appearance</h3>
        <div className="seg" role="group" aria-label="Appearance">
          {(["light", "dark", "auto"] as const).map((t) => (
            <button key={t} aria-pressed={theme === t} onClick={() => (applyTheme(t), setTheme(t))} type="button">
              {{ light: "Light", dark: "Dark", auto: "Match phone" }[t]}
            </button>
          ))}
        </div>
      </section>

      <section className="card form">
        <h3>About me</h3>
        <p className="muted small">What SB knows about your week, your people and what matters to you.</p>
        <button onClick={onAbout} type="button">
          Open About me
        </button>
      </section>

      <SiriSettings onMsg={onMsg} />

      <BriefSettings onMsg={onMsg} />

      <section className="card form">
        <h3>Passcode</h3>
        <p className="muted small">It keeps everyone else out of your notes. After 20 wrong guesses in total, new devices are locked out; this one keeps working.</p>
        <input type="password" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Passcode" autoComplete="current-password" />
        <button className="primary" onClick={saveCode} type="button">
          Save & test
        </button>
        {status && <div className="small">{status}</div>}
        {guesses.wrongGuesses > 0 && (
          <div className="row-between">
            <span className="small">
              {guesses.locked ? "New devices are locked out. " : ""}
              {guesses.wrongGuesses} wrong guess{guesses.wrongGuesses === 1 ? "" : "es"} from new devices. If they weren&apos;t yours, use a longer passcode.
            </span>
            <button
              onClick={async () => {
                const r = await fetch("/api/devices", { method: "POST", headers: { "x-sb-passcode": code.trim() } }).catch(() => null);
                if (r?.ok) setGuesses({ wrongGuesses: 0, locked: false });
                onMsg(r?.ok ? "New devices can sign in again." : "Couldn't do that. Try again when you're online.");
              }}
              type="button"
            >
              Allow new devices
            </button>
          </div>
        )}
      </section>

      <GoogleSettings key={ready} onChange={onGoogle} />
      <DriveSettings key={`drive-${ready}`} />

      <PagesSettings key={`pages${ready}`} onMsg={onMsg} />

      <WorkSettings key={`work${ready}`} onMsg={onMsg} show={toCursor} />

      <section className="card form">
        <h3>Import from Apple Notes</h3>
        <ol className="small muted steps">
          <li>
            <b>Mac (all notes at once):</b> install the free <i>Exporter</i> app from the Mac App Store, export your notes as Markdown, then pick the files below.
          </li>
          <li>
            <b>iPhone (a few notes):</b> open a note → Share → Copy, paste below. Separate several notes with a line containing <code>---</code>.
          </li>
        </ol>
        <input ref={fileRef} type="file" multiple accept=".txt,.md,.markdown,.html,.htm" hidden onChange={async (e) => e.target.files && setPreview(await readFiles(e.target.files))} />
        <button onClick={() => fileRef.current?.click()} type="button">
          Choose exported files…
        </button>
        <textarea rows={5} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="…or paste notes here (separate with ---)" />
        <button onClick={() => setPreview(splitPaste(paste))} disabled={!paste.trim()} type="button">
          Preview pasted notes
        </button>
        {preview && (
          <div className="preview">
            <b>{preview.length} notes ready</b>
            <ul className="small">
              {preview.slice(0, 8).map((n, i) => (
                <li key={i}>{n.title}</li>
              ))}
              {preview.length > 8 && <li>…and {preview.length - 8} more</li>}
            </ul>
            <p className="muted small">Each imported note is organized by the AI, which costs a little per note. Secrets are removed first.</p>
            <button className="primary" onClick={() => doImport(preview)} disabled={!preview.length} type="button">
              Import {preview.length}
            </button>{" "}
            <button className="ghost" onClick={() => setPreview(null)} type="button">
              Cancel
            </button>
          </div>
        )}
      </section>

      <section className="card form">
        <h3>Sync</h3>
        <p className="muted small">
          Enter the same passcode on each device and your notes stay in step. They are encrypted before they are stored.
        </p>
        {syncError && <div className="small">✗ {syncError}</div>}
        <button
          onClick={async () => {
            await resetSync();
            reload();
            onMsg("Comparing everything with the cloud again.");
          }}
          type="button"
        >
          Re-sync everything
        </button>
      </section>

      <section className="card form">
        <h3>Backup</h3>
        <p className="muted small">A file copy of everything, in case you ever lose your passcode.</p>
        <div className="row wrap">
          <button onClick={backup} type="button">
            Download backup
          </button>
          <input
            ref={backupRef}
            type="file"
            accept=".json"
            hidden
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = ""; // so the same file can be picked again
              if (!f) return;
              try {
                const data = readBackup(await f.text());
                if (!confirm(`Restore this backup of ${data.notes.length} notes? It brings back anything missing, including what you deleted since. Newer versions stay as they are.`)) return;
                const n = await importAll(data);
                reload();
                onMsg(n ? `Backup restored: ${n} note${n === 1 ? "" : "s"} brought back.` : "Backup checked. Every note was already here.");
              } catch (err) {
                onMsg(err instanceof Error ? err.message : "Couldn't restore that backup.");
              }
            }}
          />
          <button onClick={() => backupRef.current?.click()} type="button">
            Restore backup
          </button>
        </div>
      </section>

      <section className="card">
        <h3>Install on your phone</h3>
        <p className="small muted">
          iPhone: open this page in Safari → Share → <b>Add to Home Screen</b>. Android: Chrome menu → <b>Install app</b>. It then opens full screen and works offline.
        </p>
      </section>
    </div>
  );
}
