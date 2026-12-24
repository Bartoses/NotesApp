"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Ask } from "@/components/Ask";
import { Composer, EMPTY_DRAFT, type Draft } from "@/components/Composer";
import { useBrain, useDictation, useOnline } from "@/components/hooks";
import { Icon, Mark, type IconName } from "@/components/icons";
import { NoteDetail } from "@/components/NoteDetail";
import { Notes } from "@/components/Notes";
import { People } from "@/components/People";
import { Projects } from "@/components/Projects";
import { Review } from "@/components/Review";
import { Settings } from "@/components/Settings";
import { Today } from "@/components/Today";
import { Schedule } from "@/components/Schedule";
import { cachedCards, drainQueue, passcode, refreshCards, refreshGoogle } from "@/lib/brain";
import type { Card } from "@/lib/cards";
import type { GoogleFeed } from "@/lib/google";
import { db, kvGet, kvSet } from "@/lib/db";
import { syncNow } from "@/lib/sync";
import type { Area, Item } from "@/lib/types";

type Tab = "notes" | "today" | "projects" | "people" | "review" | "ask" | "settings";

export default function Home() {
  const brain = useBrain();
  const online = useOnline();
  const [tab, setTab] = useState<Tab>("today");
  const [area, setArea] = useState<"all" | Area>("all");
  const [openNote, setOpenNote] = useState<string | null>(null);
  const [project, setProject] = useState<string | null>(null);
  const [person, setPerson] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [needsCode, setNeedsCode] = useState(false);
  const { reload } = brain;

  // The note being written. Kept on the device as you go, so nothing is lost if the app closes.
  const [composing, setComposing] = useState(false);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const draftReady = useRef(false);
  const dict = useDictation((t) => setDraft((d) => ({ ...d, spoken: true, text: d.text && !/\s$/.test(d.text) ? `${d.text} ${t}` : d.text + t })));
  useEffect(() => {
    kvGet<Draft>("draft").then((d) => {
      if (d) setDraft((cur) => (cur.text ? cur : { ...EMPTY_DRAFT, ...d }));
      draftReady.current = true;
    });
  }, []);
  useEffect(() => {
    if (draftReady.current) kvSet("draft", draft);
  }, [draft]);
  const talk = () => {
    setComposing(true);
    if (!dict.listening && dict.supported) dict.toggle(); // started by the tap itself, as iPhones require
  };
  const closeComposer = () => {
    if (dict.listening) dict.toggle();
    setComposing(false);
  };

  const toastRef = useRef<string | null>(null);
  const msg = useCallback((m: string, quiet = false) => {
    // Quiet messages never replace an important one (e.g. a secrets warning).
    if (quiet && toastRef.current) return;
    toastRef.current = m;
    setToast(m);
    setTimeout(() => {
      if (toastRef.current === m) toastRef.current = null;
      setToast((t) => (t === m ? null : t));
    }, m.includes("secret") ? 12000 : 4000);
  }, []);

  const [syncError, setSyncError] = useState<string | null>(null);
  const syncing = useRef(false);
  const sync = useCallback(async () => {
    const code = await passcode();
    if (!code || !navigator.onLine || syncing.current) return;
    syncing.current = true;
    try {
      const run = () => syncNow(code);
      const changed = navigator.locks ? await navigator.locks.request("sb-sync", run) : await run();
      if (changed) reload();
      setSyncError(null);
    } catch (e) {
      // A dropped connection isn't worth a warning; it retries by itself.
      if (!(e instanceof TypeError)) setSyncError(e instanceof Error ? e.message : String(e));
    } finally {
      syncing.current = false;
    }
  }, [reload]);

  const [feed, setFeed] = useState<GoogleFeed | null>(null);
  const google = useCallback(async (maxAge = 5 * 60000) => setFeed(await refreshGoogle(maxAge)), []);

  const [cards, setCards] = useState<Card[]>([]);
  const pages = useCallback(async (maxAge = 5 * 60000) => setCards(await refreshCards(maxAge)), []);
  useEffect(() => {
    cachedCards().then((c) => setCards((cur) => (cur.length ? cur : c))); // the saved copy shows at once
  }, []);

  // Returning from Google's sign-in page.
  useEffect(() => {
    const r = new URLSearchParams(location.search).get("google");
    if (!r) return;
    history.replaceState(null, "", "/");
    const text: Record<string, string> = {
      connected: "Google connected. Your schedule and email are on the Today screen.",
      partial: "Google connected, but a permission box was left unticked. See Settings.",
      cancelled: "Google wasn't connected.",
      expired: "That Google sign-in timed out. Please try again in Settings.",
      failed: "Google sign-in didn't work. Please try again in Settings.",
    };
    msg(text[r] ?? text.failed);
    setTab(r === "connected" ? "today" : "settings");
    google(0);
  }, [msg, google]);

  const drain = useCallback(async () => {
    const r = await drainQueue(reload);
    if (r.processed) {
      reload();
      msg(`Organized ${r.processed} note${r.processed > 1 ? "s" : ""}.`, true);
    }
    if (r.error && /passcode|Settings/i.test(r.error)) setNeedsCode(true);
  }, [reload, msg]);

  // Register offline support, check setup, drain queue on load / when back online / periodically.
  useEffect(() => {
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") navigator.serviceWorker.register("/sw.js").catch(() => {});
    passcode().then((c) => setNeedsCode(!c));
    // Sync first so new notes are matched against projects made on other devices.
    const tick = async () => {
      void pages();
      await sync();
      await drain();
      await sync();
      await google();
    };
    tick();
    const on = () => {
      if (document.visibilityState === "visible") tick();
    };
    window.addEventListener("online", on);
    document.addEventListener("visibilitychange", on);
    const t = setInterval(on, 60000);
    return () => {
      window.removeEventListener("online", on);
      document.removeEventListener("visibilitychange", on);
      clearInterval(t);
    };
  }, [drain, sync, google, pages]);

  // Upload local edits shortly after they happen.
  useEffect(() => {
    const t = setTimeout(sync, 3000);
    return () => clearTimeout(t);
  }, [brain.notes, brain.items, brain.projects, brain.suggestions, sync]);

  // Kick the queue whenever a new pending note shows up.
  const pendingCount = brain.notes.filter((n) => n.status === "pending").length;
  useEffect(() => {
    if (pendingCount) drain();
  }, [pendingCount, drain]);

  const filtered = useMemo(() => {
    if (area === "all") return brain;
    const projects = brain.projects.filter((p) => p.area === area);
    const pids = new Set(projects.map((p) => p.id));
    const notes = brain.notes.filter((n) => !n.area || n.area === area);
    const nids = new Set(notes.map((n) => n.id));
    const items = brain.items.filter((i) => (i.projectId ? pids.has(i.projectId) : nids.has(i.noteId)));
    return { ...brain, projects, notes, items };
  }, [brain, area]);

  async function toggle(i: Item) {
    await (await db()).put("items", { ...i, status: i.status === "open" ? "done" : "open" });
    reload();
  }
  async function dismiss(i: Item) {
    await (await db()).put("items", { ...i, status: "dismissed" });
    reload();
  }
  const goProject = (id: string) => {
    setOpenNote(null);
    setProject(id);
    setTab("projects");
  };
  const goPerson = (name: string) => {
    setPerson(name);
    setTab("people");
  };

  const reviewCount = brain.suggestions.filter((s) => s.status === "pending").length + brain.projects.filter((p) => p.isNew).length;
  const note = openNote ? brain.notes.find((n) => n.id === openNote) : null;

  const tabs: { id: Tab; label: string; icon: IconName; badge?: number }[] = [
    { id: "today", label: "Today", icon: "home" },
    { id: "projects", label: "Projects", icon: "folder" },
    { id: "review", label: "Review", icon: "inbox", badge: reviewCount },
    { id: "ask", label: "Ask", icon: "chat" },
  ];
  const go = (t: Tab) => {
    setTab(t);
    if (t === "projects") setProject(null);
    if (t === "people") setPerson(null);
    window.scrollTo(0, 0);
  };
  const tabButton = (t: (typeof tabs)[number]) => (
    <button key={t.id} className={tab === t.id ? "active" : ""} aria-current={tab === t.id ? "page" : undefined} onClick={() => go(t.id)} type="button">
      <Icon name={t.icon} />
      <span>{t.label}</span>
      {!!t.badge && <span className="badge">{t.badge}</span>}
    </button>
  );

  return (
    <div className="app">
      <header className="top">
        <button className="brand" onClick={() => go("today")} type="button">
          <Mark /> SB
          {!online && <span className="offline">Offline</span>}
        </button>
        <div className="row">
          <button className="icon-btn" onClick={() => go("notes")} title="Search notes" aria-label="Search notes" type="button">
            <Icon name="search" />
          </button>
          <button className="icon-btn" onClick={() => go("settings")} title="Settings" aria-label="Settings" type="button">
            <Icon name="settings" />
          </button>
        </div>
      </header>

      {(tab === "today" || tab === "projects" || tab === "notes" || tab === "people") && (
        <div className="seg area" role="group" aria-label="Show">
          {(["all", "personal", "work"] as const).map((a) => (
            <button key={a} aria-pressed={area === a} onClick={() => setArea(a)} type="button">
              {{ all: "All", personal: "Personal", work: "Work" }[a]}
            </button>
          ))}
        </div>
      )}

      {needsCode && tab !== "settings" && (
        <button className="setup-banner" onClick={() => setTab("settings")} type="button">
          Add your passcode in Settings to turn on AI organizing. Notes still save without it.
        </button>
      )}

      {syncError && tab !== "settings" && (
        <button className="setup-banner" onClick={() => setTab("settings")} type="button">
          Sync paused: {syncError} Your notes are safe on this device.
        </button>
      )}

      <main>
        {!brain.loaded ? (
          <p className="empty">Loading…</p>
        ) : tab === "today" ? (
          <>
            <Today
              items={filtered.items}
              notes={filtered.notes}
              projects={brain.projects}
              feed={feed}
              cards={area === "all" ? cards : cards.filter((c) => c.area === area)}
              draftText={draft.text.trim()}
              onWrite={() => setComposing(true)}
              onToggle={toggle}
              onDismiss={dismiss}
              onOpenNote={setOpenNote}
              onOpenProject={goProject}
              onOpenPerson={goPerson}
              onAllNotes={() => go("notes")}
              onAllPeople={() => go("people")}
            />
            {feed && <Schedule feed={feed} reload={reload} onMsg={msg} />}
          </>
        ) : tab === "notes" ? (
          <Notes notes={filtered.notes} items={filtered.items} projects={brain.projects} onOpenNote={setOpenNote} onToggle={toggle} />
        ) : tab === "projects" ? (
          <Projects projects={filtered.projects} items={brain.items} notes={brain.notes} selected={project} onSelect={setProject} onToggle={toggle} onOpenNote={setOpenNote} reload={reload} />
        ) : tab === "people" ? (
          <People items={filtered.items} projects={brain.projects} selected={person} onSelect={setPerson} onToggle={toggle} onOpenNote={setOpenNote} />
        ) : tab === "review" ? (
          <Review suggestions={brain.suggestions} projects={brain.projects} reload={reload} onOpenProject={goProject} onOpenNote={setOpenNote} />
        ) : tab === "ask" ? (
          <Ask online={online} />
        ) : (
          <Settings
            reload={() => {
              reload();
              passcode().then((c) => setNeedsCode(!c));
              sync().then(drain).then(() => google(0));
              void pages(0);
            }}
            onMsg={msg}
            syncError={syncError}
            onGoogle={() => google(0)}
          />
        )}
      </main>

      {note && (
        <NoteDetail note={note} items={brain.items} projects={brain.projects} onClose={() => setOpenNote(null)} onToggle={toggle} onOpenProject={goProject} reload={reload} onMsg={msg} />
      )}

      {toast && !composing && (
        <div className="toast" onClick={() => ((toastRef.current = null), setToast(null))}>
          {toast}
        </div>
      )}

      {composing && (
        <Composer
          draft={draft}
          setDraft={setDraft}
          dict={dict}
          projects={brain.projects}
          items={brain.items}
          notes={brain.notes}
          online={online}
          onClose={closeComposer}
          onSaved={(m) => {
            setComposing(false);
            reload();
            msg(m);
          }}
        />
      )}

      <nav className="tabs">
        {tabs.slice(0, 2).map(tabButton)}
        <button className="fab" onClick={talk} aria-label="New voice note" type="button">
          <Icon name="mic" size={28} />
        </button>
        {tabs.slice(2).map(tabButton)}
      </nav>
    </div>
  );
}
