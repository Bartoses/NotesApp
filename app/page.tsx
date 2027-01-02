"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { About } from "@/components/About";
import { Ask } from "@/components/Ask";
import { Cards, Pages, useSeenCards } from "@/components/Cards";
import { Focus } from "@/components/Focus";
import { asSuggestion, Heads } from "@/components/Heads";
import { Menu } from "@/components/Menu";
import { useOpen, useWide } from "@/components/useMenu";
import { guessed, headsFor, known, type Head } from "@/lib/about";
import { Composer, EMPTY_DRAFT, type Draft } from "@/components/Composer";
import { ItemSheet } from "@/components/ItemSheet";
import { Todos } from "@/components/Todos";
import { useView, type Tab } from "@/components/useView";
import { useBrain, useDictation, useOnline } from "@/components/hooks";
import { Icon, Mark, type IconName } from "@/components/icons";
import { NoteDetail } from "@/components/NoteDetail";
import { Notes } from "@/components/Notes";
import { People } from "@/components/People";
import { Projects } from "@/components/Projects";
import { Review } from "@/components/Review";
import { Settings } from "@/components/Settings";
import { FoundSheet } from "@/components/FoundSheet";
import { EventSheet } from "@/components/EventSheet";
import { useAccounts, type Side } from "@/components/useCalendar";
import { addToCalendar, takeBack, type Added } from "@/lib/add";
import { findInCalendar, sameEvent } from "@/lib/calendar";
import { checkDay } from "@/lib/day";
import { Export } from "@/components/Export";
import { Sort } from "@/components/Sort";
import { useFreshVersion } from "@/components/useFreshVersion";
import { PRIORITY_LABEL } from "@/components/ui";
import { Snow } from "@/components/Snow";
import { MyWeek, Someday } from "@/components/Later";
import { Today } from "@/components/Today";
import { Schedule } from "@/components/Schedule";
import { todayISO, cachedCards, cachedGoogle, cachedWeather, drainQueue, passcode, prioritizeNote, refreshCards, refreshGoogle, refreshHeads, refreshWeather, refreshWeek } from "@/lib/brain";
import type { Card } from "@/lib/cards";
import { backAtWork, offWork, type GoogleFeed } from "@/lib/google";
import { db, kvGet, kvSet, uid } from "@/lib/db";
import { syncNow } from "@/lib/sync";
import { openSlots, slotEvent, REASONS, type Reason, type Slot } from "@/lib/week";
import { putOff, waitingUpdates, withPatch } from "@/lib/updates";
import type { Item, Note, Priority, Project, Suggestion } from "@/lib/types";
import type { Show } from "@/lib/area";
import { pressingCount } from "@/lib/focus";
import { useShow } from "@/components/useShow";
import type { Weather } from "@/lib/weather";

/** The part of the brain that belongs to one half of life. */
function only<T extends { projects: Project[]; notes: Note[]; items: Item[] }>(brain: T, area: Show): T {
  if (area === "all") return brain;
  const projects = brain.projects.filter((p) => p.area === area);
  const pids = new Set(projects.map((p) => p.id));
  const notes = brain.notes.filter((n) => !n.area || n.area === area);
  const nids = new Set(notes.map((n) => n.id));
  const items = brain.items.filter((i) => (i.projectId ? pids.has(i.projectId) : nids.has(i.noteId)));
  return { ...brain, projects, notes, items };
}

/** " until Monday, Jan 4", or nothing when it's only today or SB can't see that far. */
function backText(feed: GoogleFeed | null): string {
  const d = feed && backAtWork(feed.events);
  if (!d) return "";
  const days = Math.round((d.getTime() - new Date().setHours(0, 0, 0, 0)) / 86400000);
  return days === 1 ? " today" : ` until ${d.toLocaleDateString(undefined, { weekday: "long", ...(days > 6 ? { month: "short", day: "numeric" } : {}) })}`;
}

export default function Home() {
  const brain = useBrain();
  const online = useOnline();
  const { view, nav, back } = useView();
  const { tab, project, person, note: openNote, compose: composing } = view;
  const setTab = useCallback((t: Tab) => nav({ tab: t, note: null, item: null, compose: false }), [nav]);
  const setOpenNote = (id: string) => nav({ note: id, item: null });
  const openItem = (i: Item) => nav({ item: i.id });
  const [searching, setSearching] = useState(false);
  const [area, setArea] = useState<Show>("all");
  const [toast, setToast] = useState<string | null>(null);
  const [undo, setUndo] = useState<Item[] | null>(null);
  const [undoWith, setUndoWith] = useState<(() => Promise<unknown>) | null>(null);
  const [feed, setFeed] = useState<GoogleFeed | null>(null);
  const dayStart = new Date().setHours(0, 0, 0, 0);
  const off = !!feed && offWork(feed.events, todayISO(), dayStart, Date.now());
  const [show, setShow] = useShow(tab !== "today" || composing || Boolean(openNote || view.item || undo || undoWith), off);
  const accounts = useAccounts(feed);
  const [needsCode, setNeedsCode] = useState(false);
  const { reload } = brain;

  // The note being written. Kept on the device as you go, so nothing is lost if the app closes.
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
    nav({ compose: true });
    if (!dict.listening && dict.supported) dict.toggle(); // started by the tap itself, as iPhones require
  };
  const { listening, toggle: toggleMic } = dict;
  useEffect(() => {
    if (!composing && listening) toggleMic(); // also when closed with the phone's back button
  }, [composing, listening, toggleMic]);

  const toastRef = useRef<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const msg = useCallback((m: string, quiet = false) => {
    // Quiet messages never replace an important one (e.g. a secrets warning).
    if (quiet && toastRef.current) return;
    toastRef.current = m;
    setUndo(null);
    setUndoWith(null);
    setToast(m);
    clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => {
      toastRef.current = null;
      setToast(null);
      setUndo(null);
      setUndoWith(null);
    }, m.includes("secret") ? 12000 : 6000);
  }, []);

  const [syncError, setSyncError] = useState<string | null>(null);
  const syncing = useRef<Promise<void> | null>(null);
  /** `after`: something new is waiting in the cloud, so a sync already under way may have missed it. */
  const sync = useCallback(async (after = false) => {
    const code = await passcode();
    if (after) while (syncing.current) await syncing.current;
    if (!code || !navigator.onLine || syncing.current) return;
    let done = () => {};
    syncing.current = new Promise((r) => (done = r));
    try {
      const run = () => syncNow(code);
      const changed = navigator.locks ? await navigator.locks.request("sb-sync", run) : await run();
      if (changed) reload();
      setSyncError(null);
    } catch (e) {
      // A dropped connection isn't worth a warning; it retries by itself.
      if (!(e instanceof TypeError)) setSyncError(e instanceof Error ? e.message : String(e));
    } finally {
      syncing.current = null;
      done();
    }
  }, [reload]);

  const google = useCallback(async (maxAge = 5 * 60000) => setFeed(await refreshGoogle(maxAge)), []);
  useEffect(() => {
    cachedGoogle().then((f) => setFeed((cur) => cur ?? f)); // so a day off is known right away
  }, []);

  const [cards, setCards] = useState<Card[]>([]);
  const pages = useCallback(async (maxAge = 5 * 60000) => setCards(await refreshCards(maxAge)), []);
  useEffect(() => {
    cachedCards().then((c) => setCards((cur) => (cur.length ? cur : c))); // the saved copy shows at once
  }, []);

  const [weather, setWeather] = useState<Weather | null>(null);
  const snow = useCallback(async (maxAge = 30 * 60000) => setWeather(await refreshWeather(maxAge)), []);
  useEffect(() => {
    cachedWeather().then((w) => setWeather((cur) => cur ?? w));
  }, []);

  // Once a day SB looks for things worth pointing out. It takes a while, so nothing waits for it.
  const ahead = useCallback(
    async (again = false) => {
      if (again) await sync(true); // so it sees what was just written
      const ran = await refreshHeads(again);
      if (ran) await sync(true);
      return ran;
    },
    [sync],
  );

  // Once a week it suggests times to keep, or whenever asked.
  const plan = useCallback(
    async (again = false) => {
      if (again) await sync(true);
      const ran = await refreshWeek(again);
      if (ran) await sync(true);
      return ran;
    },
    [sync],
  );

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
    void google(0).then(() => plan()).catch(() => {});
  }, [msg, google, setTab, plan]);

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
      void snow();
      await sync();
      await drain();
      await sync();
      await google();
      ahead().catch(() => {}); // tries again later
      plan().catch(() => {});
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
  }, [drain, sync, google, pages, snow, ahead, plan]);

  // Upload local edits shortly after they happen.
  useEffect(() => {
    const t = setTimeout(sync, 3000);
    return () => clearTimeout(t);
  }, [brain.notes, brain.items, brain.projects, brain.suggestions, brain.about, brain.heads, brain.slots, sync]);

  // Kick the queue whenever a new pending note shows up.
  const pendingCount = brain.notes.filter((n) => n.status === "pending").length;
  useEffect(() => {
    if (pendingCount) drain();
  }, [pendingCount, drain]);

  const filtered = useMemo(() => only(brain, area), [brain, area]); // Browse
  const part: Show = off && show === "all" ? "personal" : show; // on a day off, work only shows when asked for
  const mine = useMemo(() => only(brain, part), [brain, part]); // Today
  const myCards = useMemo(() => (part === "all" ? cards : cards.filter((c) => c.area === part)), [cards, part]);
  const { seen: seenPages, look } = useSeenCards(cards);
  const other = useMemo(() => {
    if (show === "all" || (off && show === "personal")) return null;
    const them = show === "work" ? "personal" : "work";
    const here = new Set(mine.items.map((i) => i.id));
    const count = pressingCount(only(brain, them).items.filter((i) => !here.has(i.id)), todayISO(), cards.filter((c) => c.area === them)) + headsFor(brain.heads, todayISO(), brain.about, brain.items).filter((h) => h.area === them).length;
    return count ? { name: them === "work" ? "Work" : "Personal", count, onShow: () => setShow(them) } : null;
  }, [brain, show, mine, cards, setShow, off]);

  /** Changes a to-do and offers to undo it. */
  async function change(i: Item, patch: Partial<Item>, message: string) {
    await (await db()).put("items", withPatch(i, patch));
    reload();
    msg(message);
    setUndo([i]);
  }
  async function put(...list: Item[]) {
    const tx = (await db()).transaction("items", "readwrite");
    for (const i of list) await tx.store.put(i);
    await tx.done;
    await reload();
  }
  async function prioritize(id: string, p: Priority) {
    const before = await prioritizeNote(id, p);
    reload();
    msg(`${PRIORITY_LABEL[p]} priority.`);
    if (before.length) setUndo(before);
  }
  async function undoLast() {
    if (undoWith) {
      try {
        await undoWith();
      } catch (x) {
        return msg(x instanceof Error ? x.message : "SB couldn't undo that.");
      }
      reload();
      return msg("Undone.");
    }
    if (!undo) return;
    await put(...undo);
    msg("Undone.");
  }
  async function decide(s: Slot, status: "held" | "no", reason?: Reason) {
    await (await db()).put("slots", { ...s, status, heldAt: status === "held" ? Date.now() : undefined, ...(reason ? { reason } : {}) });
    reload();
    msg(status === "held" ? "Press Save in Google Calendar to keep it." : reason ? `${REASONS[reason]}. SB will remember.` : "OK, not this time.");
    if (!reason) setUndoWith(() => async () => (await db()).put("slots", s));
  }
  const toggle = (i: Item) => change(i, { status: i.status === "open" ? "done" : "open" }, i.status === "open" ? "Done." : "Reopened.");
  const goProject = (id: string) => nav({ tab: "projects", project: id, note: null, item: null });
  const tomorrow = (i: Item) => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return change(i, putOff(i, todayISO(d)), "Back tomorrow.");
  };

  // Changes SB made because of a note stay announced on Today until Review has been opened.
  const [seen, setSeen] = useState<number | null>(null);
  useEffect(() => {
    kvGet<number>("updatesSeen").then((t) => setSeen(t ?? 0));
  }, []);
  const made = brain.suggestions.filter((s) => s.kind === "todo_update" && s.status === "approved");
  const newest = Math.max(0, ...made.map((s) => s.createdAt));
  useEffect(() => {
    if (tab !== "review" || seen === null || newest <= seen) return;
    setSeen(newest);
    kvSet("updatesSeen", newest);
  }, [tab, newest, seen]);
  const updated = seen === null ? 0 : made.filter((s) => s.createdAt > Math.max(seen, Date.now() - 2 * 86400000)).length;

  const reviewCount = waitingUpdates(brain.suggestions, brain.items).length + brain.suggestions.filter((s) => s.status === "pending" && s.kind !== "todo_update").length + brain.projects.filter((p) => p.isNew).length + brain.about.filter(guessed).length;
  const note = openNote ? brain.notes.find((n) => n.id === openNote) : null;
  const sideOf = (n: Note | undefined, i?: Item): Side => (brain.projects.find((p) => p.id === i?.projectId)?.area ?? n?.pinned?.area ?? n?.area) === "work" ? "work" : "personal";
  /** What the calendar form starts with. It fills in further as SB works out a new note; what the user typed wins. */
  const eventStart = (): { start: Suggestion; side: Side; filling?: boolean } | null => {
    const [kind, id] = (view.event ?? "").split(":");
    if (kind === "slot" || kind === "head") {
      const slot = brain.slots.find((x) => x.id === id);
      const head = brain.heads.find((x) => x.id === id);
      return slot ? { start: slotEvent(slot), side: "personal" } : head ? { start: asSuggestion(head), side: head.area } : null;
    }
    if (kind === "suggestion") {
      const s = brain.suggestions.find((x) => x.id === id);
      return s ? { start: s, side: sideOf(brain.notes.find((n) => n.id === s.noteId)) } : null;
    }
    const i = kind === "item" ? brain.items.find((x) => x.id === id) : undefined;
    const n = brain.notes.find((x) => x.id === (i?.noteId ?? id));
    if (!i && !n) return null;
    // SB may have worked the details out already.
    const s = !i && brain.suggestions.find((x) => x.noteId === id && x.kind === "calendar_event" && x.status === "pending");
    if (s) return { start: s, side: sideOf(n) };
    const filling = !i && online && (n?.status === "pending" || n?.status === "processing");
    const due = i ? i.due : brain.items.filter((x) => x.noteId === id && x.status === "open" && x.due).map((x) => x.due!).sort()[0];
    const body = n?.body.trim() ?? "";
    const details = i ? "" : body.startsWith(n!.title) ? body.slice(n!.title.length).trim() : body === n!.title ? "" : body;
    return { start: { id: uid(), noteId: n?.id ?? "", kind: "calendar_event", title: i?.text ?? n!.title, details: details.slice(0, 1500), date: due ?? null, time: null, durationMinutes: 60, location: null, status: "pending", createdAt: Date.now() }, side: sideOf(n, i), filling };
  };
  /** Marks where an event came from as dealt with. Returns how to put that back. */
  async function settle(from: string, e: Suggestion, added?: Added) {
    const d = await db();
    const [kind, id] = from.split(":");
    const back: (() => Promise<unknown>)[] = added ? [() => takeBack(added)] : [];
    const slot = kind === "slot" && brain.slots.find((x) => x.id === id);
    const head = kind === "head" && brain.heads.find((x) => x.id === id);
    if (slot) {
      await d.put("slots", { ...slot, status: "held", heldAt: Date.now() });
      back.push(() => d.put("slots", slot));
    } else if (head) {
      await d.put("heads", { ...head, status: "done" });
      back.push(() => d.put("heads", head));
    } else {
      const before = brain.suggestions.find((x) => x.id === e.id);
      await d.put("suggestions", { ...e, title: e.title.trim(), status: "approved" });
      back.push(() => d.put("suggestions", before ?? { ...e, status: "rejected" }));
      // The same event may be waiting in Review as well.
      for (const s of brain.suggestions)
        if (s.id !== e.id && s.kind === "calendar_event" && s.status === "pending" && (sameEvent(s, e) || (s.noteId === e.noteId && s.date === e.date && s.time === e.time))) {
          await d.put("suggestions", { ...s, status: "approved" });
          back.push(() => d.put("suggestions", s));
        }
    }
    return async () => {
      for (const step of back) await step();
      void google(0);
    };
  }
  async function settled(from: string, e: Suggestion, message: string, added?: Added) {
    const putBack = await settle(from, e, added);
    await reload();
    msg(message);
    if (added) {
      setUndoWith(() => putBack);
      void google(0);
    }
  }
  /** One tap when the time is free. Anything to decide on opens the form, which shows the day. */
  async function addNow(from: string, e: Suggestion, side: Side) {
    const account = accounts.account(side);
    const seen = e.date ? await checkDay(e.date, true) : null;
    if (!seen?.canAdd.includes(account) || seen.failed.length || findInCalendar(e, seen.events)) return nav({ event: from });
    const added = { account, key: uid() };
    try {
      await addToCalendar(e, added);
    } catch (x) {
      return msg(x instanceof Error ? x.message : "That didn't work. Try again.");
    }
    await settled(from, e, `Added: ${e.title}, ${new Date(`${e.date}T${e.time ?? "12:00"}`).toLocaleString([], { weekday: "short", ...(e.time ? { hour: "numeric", minute: "2-digit" } : {}) })}.`, added);
  }
  const waiting = (noteId: string) => brain.suggestions.filter((s) => s.noteId === noteId && s.kind === "calendar_event" && s.status === "pending").sort((a, b) => `${a.date ?? "9"}${a.time ?? ""}`.localeCompare(`${b.date ?? "9"}${b.time ?? ""}`));
  const foundIn = view.event?.startsWith("found:") ? brain.notes.find((n) => `found:${n.id}` === view.event) : undefined;
  /** Adds each one that is still free, looking again just before. Returns what couldn't be added. */
  async function addAll(list: Suggestion[], account: string): Promise<string> {
    const undoAll: (() => Promise<void>)[] = [];
    let problem = "";
    for (const e of list) {
      const seen = await checkDay(e.date!, true);
      const unsure = !seen || seen.failed.length > 0;
      if (unsure || findInCalendar(e, seen.events)) {
        problem = !unsure ? "Your calendar changed, so some weren't added. Have a look at what's left." : "SB couldn't check all your calendars, so some weren't added. Try again, or tap a date to add it yourself.";
        continue;
      }
      const added = { account, key: uid() };
      try {
        await addToCalendar(e, added);
      } catch (x) {
        problem = x instanceof Error ? x.message : "Some couldn't be added. Try again.";
        break;
      }
      undoAll.push(await settle(`suggestion:${e.id}`, e, added));
    }
    if (undoAll.length) {
      await reload();
      msg(`Added ${undoAll.length} to your calendar.`);
      setUndoWith(() => async () => {
        for (const u of undoAll) await u();
      });
      void google(0);
    }
    if (!problem && undoAll.length === waiting(list[0].noteId).length) back();
    return problem;
  }
  /** They are in the calendar already, so nothing is left to do. */
  async function clearFound(list: Suggestion[]) {
    const d = await db();
    for (const s of list) await d.put("suggestions", { ...s, status: "approved" });
    await reload();
    back();
  }
  const event = view.event && !foundIn ? eventStart() : null;
  const addEvent = (from: string) => nav({ event: from, item: null }, Boolean(view.item));
  const item = view.item ? brain.items.find((i) => i.id === view.item) : null;
  const wide = useWide();
  const [menuOpen, flipMenu] = useOpen("sb-menu");
  const overlay = Boolean(note || item || event || foundIn || (view.menu && !wide));
  useEffect(() => {
    if (!overlay) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && back();
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [overlay, back]);

  const tabs: { id: Tab; label: string; icon: IconName; badge?: number }[] = [
    { id: "today", label: "Today", icon: "home" },
    { id: "todos", label: "Browse", icon: "folder" },
    { id: "review", label: "Review", icon: "inbox", badge: reviewCount },
    { id: "ask", label: "Ask", icon: "chat" },
  ];
  const go = (t: Tab) => {
    setSearching(false);
    nav({ tab: t, project: null, person: null, note: null, item: null, compose: false });
  };
  const search = () => (setArea("all"), go("notes"), setSearching(true));
  const ahead7 = tab === "upcoming" || tab === "someday";
  const browsing = tab === "todos" || tab === "projects" || tab === "people" || tab === "notes";
  // Update by itself when it can't interrupt anything.
  useFreshVersion(brain.loaded && !overlay && !composing && (tab === "today" || tab === "focus" || tab === "pages" || tab === "snow" || browsing || ahead7) && !searching && !undo && !undoWith);
  const onToday = tab === "today" || tab === "focus" || tab === "pages"; // these follow Today's All / Personal / Work
  const isOn = (t: Tab) => tab === t || (t === "todos" && (browsing || ahead7 || tab === "sort" || tab === "export")) || (t === "today" && (tab === "snow" || tab === "focus" || tab === "pages"));
  const tabButton = (t: (typeof tabs)[number]) => (
    <button key={t.id} className={isOn(t.id) ? "active" : ""} aria-current={isOn(t.id) ? "page" : undefined} onClick={() => (t.id === "todos" && !browsing && setArea("all"), go(t.id))} type="button">
      <Icon name={t.icon} />
      <span>{t.label}</span>
      {!!t.badge && <span className="badge">{t.badge}</span>}
    </button>
  );

  // The menu's projects: the busiest ones, and only this half of life while Today shows one.
  const busy = new Map<string, number>();
  for (const i of brain.items) if (i.status === "open" && i.projectId) busy.set(i.projectId, (busy.get(i.projectId) ?? 0) + 1);
  const menuProjects = brain.projects.filter((p) => (show === "all" || p.area === show) && (busy.has(p.id) || p.id === project)).sort((a, b) => (busy.get(b.id) ?? 0) - (busy.get(a.id) ?? 0));
  const few = (["work", "personal"] as const).flatMap((a) => menuProjects.filter((p) => p.area === a).filter((p, n) => n < 5 || p.id === project));
  const menu = (drawer: boolean) => (
    <Menu
      drawer={drawer}
      open={drawer || menuOpen}
      onFlip={drawer ? back : flipMenu}
      tab={tab}
      project={project}
      projects={few}
      items={brain.items}
      review={reviewCount}
      pages={{ count: myCards.length, urgent: myCards.filter((c) => c.urgent).length }}
      online={online}
      draft={Boolean(draft.text.trim())}
      onGo={(t) => ((t === "todos" || t === "upcoming" || t === "someday" || t === "projects" || t === "people" || t === "notes") && setArea("all"), go(t))}
      onProject={(id) => (setSearching(false), nav({ tab: "projects", project: id, person: null, note: null, item: null, compose: false }))}
      onSearch={search}
      onWrite={() => nav({ compose: true })}
      onTalk={talk}
    />
  );

  return (
    <div className={wide ? `app wide ${menuOpen ? "" : "folded"}` : "app"}>
      {wide && menu(false)}
      {!wide && view.menu && (
        <div className="sheet side-sheet" role="dialog" aria-modal="true" aria-label="Menu" onClick={(e) => e.target === e.currentTarget && back()}>
          {menu(true)}
        </div>
      )}
      {!wide && <header className="top">
        <button className="icon-btn" onClick={() => nav({ menu: true })} aria-label="Menu" type="button">
          <Icon name="menu" />
        </button>
        <button className="brand" onClick={() => go("today")} type="button">
          <Mark /> SB
          {!online && <span className="offline">Offline</span>}
        </button>
        <div className="row">
          <button className="icon-btn" onClick={search} title="Search notes" aria-label="Search notes" type="button">
            <Icon name="search" />
          </button>
          <button className="icon-btn" onClick={() => go("settings")} title="Settings" aria-label="Settings" type="button">
            <Icon name="settings" />
          </button>
        </div>
      </header>}

      {(onToday || browsing || ahead7) && (
        <div className="seg area" role="group" aria-label="Show">
          {(["all", "personal", "work"] as const).map((a) => (
            <button key={a} aria-pressed={(onToday ? show : area) === a} onClick={() => (onToday ? setShow(a) : setArea(a))} type="button">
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

      {browsing && !(tab === "projects" && brain.projects.some((p) => p.id === project)) && !(tab === "people" && person) && (
        <div className="subtabs" role="group" aria-label="Browse">
          {(["todos", "projects", "people", "notes"] as const).map((t) => (
            <button key={t} aria-pressed={tab === t} onClick={() => go(t)} type="button">
              {{ todos: "To-dos", projects: "Projects", people: "People", notes: "Notes" }[t]}
            </button>
          ))}
        </div>
      )}

      <main>
        {!brain.loaded ? (
          <p className="empty">Loading…</p>
        ) : tab === "today" ? (
          <Today
              wide={wide}
              items={mine.items}
              notes={mine.notes}
              projects={brain.projects}
              feed={feed}
              cards={myCards}
              pages={<Cards cards={myCards} today={todayISO()} seen={seenPages} onLook={look} room={wide ? 6 : 3} onAll={() => nav({ tab: "pages" })} />}
              off={off ? { back: backText(feed), onWork: show === "work" ? null : () => setShow("work") } : null}
              weather={show === "work" ? null : weather}
              onSnow={() => nav({ tab: "snow" })}
              draftText={draft.text.trim()}
              onWrite={() => nav({ compose: true })}
              onToggle={toggle}
              onOpenItem={openItem}
              onOpenNote={setOpenNote}
              onOpenProject={goProject}
              onTomorrow={tomorrow}
              other={other}
              onAllNotes={() => (setArea(show), go("notes"))}
              onFocus={() => nav({ tab: "focus" })}
              onAllPeople={() => (setArea(show), go("people"))}
              onUpcoming={() => (setArea(show), go("upcoming"))}
              ideas={part === "work" ? 0 : openSlots(brain.slots, feed, weather).length}
              updated={updated}
              onSeeUpdates={() => go("review")}
              heads={
                <Heads
                  list={headsFor(brain.heads, todayISO(), brain.about, brain.items).filter((h) => part === "all" || h.area === part)}
                  all={brain.heads}
                  feed={feed}
                  items={brain.items}
                  onOpenItem={openItem}
                  reload={reload}
                  onHold={(h) => addNow(`head:${h.id}`, asSuggestion(h), h.area)}
                  onMsg={(m, before) => {
                    msg(m);
                    if (before) setUndoWith(() => async () => (await db()).put("heads", before));
                  }}
                />
              }
              onAbout={brain.about.some(known) || needsCode || !brain.notes.length ? null : () => nav({ tab: "about" })}
              email={feed && <Schedule feed={feed} reload={reload} onMsg={msg} />}
          />
        ) : tab === "focus" ? (
          <Focus items={mine.items} projects={brain.projects} onToggle={toggle} onOpenItem={openItem} onBack={back} />
        ) : tab === "pages" ? (
          <Pages cards={myCards} today={todayISO()} seen={seenPages} onLook={look} />
        ) : tab === "todos" ? (
          <Todos onUpcoming={() => go("upcoming")} onSomeday={() => go("someday")} items={filtered.items} projects={brain.projects} onToggle={toggle} onOpenItem={openItem} onSort={(level) => nav({ tab: "sort", level })} onExport={(level) => nav({ tab: "export", level, project: null })} />
        ) : tab === "upcoming" ? (
          <MyWeek
            items={filtered.items}
            projects={brain.projects}
            feed={feed}
            weather={weather}
            slots={area === "work" ? null : brain.slots}
            onToggle={toggle}
            onOpenItem={openItem}
            onSlot={decide}
            onHold={(s) => addNow(`slot:${s.id}`, slotEvent(s), "personal")}
            onPlan={() =>
              plan(true).then(
                (ran) => msg(ran ? "Your week is planned. Hold the times you want to keep." : "SB planned a moment ago. It can plan up to 5 times a day, so try again shortly."),
                (e) => msg(e instanceof TypeError ? "You're offline." : e.message),
              )
            }
          />
        ) : tab === "someday" ? (
          <Someday items={filtered.items} projects={brain.projects} onToggle={toggle} onOpenItem={openItem} />
        ) : tab === "export" ? (
          <Export brain={brain} project={project} level={view.level} onBack={back} onConnect={() => nav({ tab: "settings", project: "cursor" })} onMsg={msg} />
        ) : tab === "sort" && view.level ? (
          <Sort level={view.level} items={filtered.items} projects={brain.projects} onPut={put} onOpenNote={setOpenNote} onBack={back} />
        ) : tab === "notes" ? (
          <Notes key={String(searching)} focus={searching} onOpenItem={openItem} notes={filtered.notes} items={filtered.items} projects={brain.projects} onOpenNote={setOpenNote} onToggle={toggle} onExport={() => nav({ tab: "export", level: null, project: null })} />
        ) : tab === "projects" ? (
          <Projects projects={filtered.projects} items={brain.items} notes={brain.notes} selected={project} onSelect={(id) => (id ? nav({ project: id }) : back())} onOpenItem={openItem} onToggle={toggle} onOpenNote={setOpenNote} onExport={() => nav({ tab: "export", level: null })} reload={reload} />
        ) : tab === "people" ? (
          <People items={filtered.items} projects={brain.projects} selected={person} onSelect={(p) => (p ? nav({ person: p }) : back())} onToggle={toggle} onOpenItem={openItem} />
        ) : tab === "review" ? (
          <Review feed={feed} about={brain.about} suggestions={brain.suggestions} items={brain.items} onMsg={msg} projects={brain.projects} reload={reload} onOpenProject={goProject} onOpenNote={setOpenNote} onEvent={addEvent} onAdd={(s) => addNow(`suggestion:${s.id}`, s, sideOf(brain.notes.find((n) => n.id === s.noteId)))} />
        ) : tab === "snow" ? (
          <Snow weather={weather} onBack={back} />
        ) : tab === "about" ? (
          <About
            about={brain.about}
            reload={reload}
            onBack={back}
            onLook={() =>
              ahead(true).then(
                (ran) => msg(ran ? "SB took a fresh look. Anything it found is on Today." : "SB looked a moment ago. It can look up to 5 times a day, so try again shortly."),
                (e) => msg(e instanceof TypeError ? "You're offline." : e.message),
              )
            }
          />
        ) : tab === "ask" ? (
          <Ask online={online} />
        ) : (
          <Settings
            toCursor={project === "cursor"}
            onAbout={() => nav({ tab: "about" })}
            reload={() => {
              reload();
              passcode().then((c) => setNeedsCode(!c));
              sync().then(drain).then(() => google(0));
              void pages(0);
              void snow(0);
            }}
            onMsg={msg}
            syncError={syncError}
            onGoogle={() => google(0)}
          />
        )}
      </main>

      {note && (
        <NoteDetail note={note} suggestions={brain.suggestions} items={brain.items} projects={brain.projects} onClose={back} onToggle={toggle} onOpenItem={openItem} onOpenProject={goProject} onPrioritize={(p) => prioritize(note.id, p)} onEvent={() => addEvent(`${waiting(note.id).length > 1 ? "found" : "note"}:${note.id}`)} reload={reload} onMsg={msg} />
      )}

      {item && (
        <ItemSheet
          item={item}
          project={brain.projects.find((p) => p.id === item.projectId)}
          onClose={back}
          onEvent={() => addEvent(`item:${item.id}`)}
          onOpenNote={!note && brain.notes.some((n) => n.id === item.noteId) ? () => nav({ note: item.noteId, item: null }, true) : undefined}
          onChange={(patch, message) => {
            back();
            change(item, patch, message);
          }}
        />
      )}

      {event && (
        <EventSheet
          key={view.event}
          {...event}
          suggestions={brain.suggestions}
          feed={feed}
          accounts={accounts}
          onClose={back}
          onDone={async (e, m, added) => {
            const from = view.event!;
            back();
            await settled(from, e, m, added);
          }}
        />
      )}

      {foundIn && (
        <FoundSheet
          note={foundIn}
          list={waiting(foundIn.id)}
          side={sideOf(foundIn)}
          online={online}
          suggestions={brain.suggestions}
          feed={feed}
          accounts={accounts}
          onAdd={addAll}
          onClear={clearFound}
          onOpen={(s) => nav({ event: `suggestion:${s.id}` })}
          onClose={back}
        />
      )}

      {toast && !composing && !item && !event && !foundIn && (
        <div className="toast" role="status" onClick={() => ((toastRef.current = null), setToast(null))}>
          <span className="grow">{toast}</span>
          {(undo || undoWith) && (
            <button onClick={(e) => (e.stopPropagation(), undoLast())} type="button">
              Undo
            </button>
          )}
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
          onClose={back}
          onSaved={(m, calendar) => {
            if (calendar) nav({ compose: false, event: calendar }, true);
            else back();
            void reload();
            msg(m);
          }}
        />
      )}

      {!wide && <nav className={tab === "about" ? "tabs no-mic" : "tabs"}>
        {tabs.slice(0, 2).map(tabButton)}
        <button className="fab" onClick={talk} aria-label="New voice note" type="button">
          <Icon name="mic" size={28} />
        </button>
        {tabs.slice(2).map(tabButton)}
      </nav>}
    </div>
  );
}
