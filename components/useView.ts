"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { Priority } from "@/lib/types";

export type Tab = "focus" | "pages" | "todos" | "upcoming" | "someday" | "notes" | "today" | "projects" | "people" | "review" | "ask" | "snow" | "sort" | "export" | "about" | "settings";
export interface View {
  tab: Tab;
  project: string | null;
  person: string | null;
  note: string | null; // open on top of the tab
  item: string | null; // to-do actions, on top of everything else
  event?: string | null; // adding to the calendar, from "note:…", "item:…" or "suggestion:…"
  compose: boolean;
  menu?: boolean; // the side menu, open over a phone's screen
  level: Priority | null; // the priority being sorted or copied
}
const HOME: View = { tab: "today", project: null, person: null, note: null, item: null, event: null, compose: false, menu: false, level: null };
const place = (v: View) => `${v.tab}|${v.project}|${v.person}`;

/** Where you are in the app, kept in the browser's history so the phone's back swipe or button works. */
export function useView() {
  const [view, setView] = useState<View>(HOME);
  const current = useRef(view);
  const scroll = useRef<number | null>(null);

  const show = useCallback((v: View, y: number) => {
    if (place(v) !== place(current.current)) scroll.current = y;
    current.current = v;
    setView(v);
  }, []);

  const nav = useCallback(
    (patch: Partial<View>, replace = false) => {
      const next = { ...current.current, menu: false, ...patch };
      if (current.current.menu && !next.menu) {
        // Going somewhere from the menu takes the menu's place, so going back skips it.
        if (JSON.stringify(next) === JSON.stringify({ ...current.current, menu: false })) return history.back();
        replace = true;
      }
      if (JSON.stringify(next) === JSON.stringify(current.current)) return window.scrollTo(0, 0);
      if (replace) history.replaceState({ ...history.state, sb: next }, "");
      else {
        history.replaceState({ ...history.state, sb: current.current, y: window.scrollY }, "");
        history.pushState({ sb: next }, "");
      }
      show(next, 0);
    },
    [show],
  );
  const leaving = useRef(0);
  const back = useCallback(() => {
    if (Date.now() - leaving.current < 600) return; // a double tap must not go back twice
    leaving.current = Date.now();
    history.back();
  }, []);

  useEffect(() => {
    const pop = (e: PopStateEvent) => {
      leaving.current = 0;
      show(e.state?.sb ?? HOME, e.state?.y ?? 0);
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, [show]);
  useLayoutEffect(() => {
    if (scroll.current === null) return;
    window.scrollTo(0, scroll.current);
    scroll.current = null;
  }, [view]);

  return { view, nav, back };
}
