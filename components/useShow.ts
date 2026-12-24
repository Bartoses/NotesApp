"use client";
import { useCallback, useEffect, useState } from "react";
import { byClock, stretch, type Show } from "@/lib/area";

const KEY = "sb-show";

function current(off: boolean): Show {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? "null") as { show: Show; until: string } | null;
    if (s?.until === stretch() && ["all", "personal", "work"].includes(s.show)) return s.show;
  } catch {
    /* fall back to the clock */
  }
  return byClock(off);
}

/** What Today shows: follows the clock, unless switched by hand for now. `steady` holds it while you're in the middle of something. */
export function useShow(steady: boolean, off: boolean): [Show, (s: Show) => void] {
  const [show, setShow] = useState<Show>("all");
  useEffect(() => {
    if (steady) return;
    const check = () => setShow(current(off));
    check();
    document.addEventListener("visibilitychange", check);
    const t = setInterval(check, 60000);
    return () => {
      document.removeEventListener("visibilitychange", check);
      clearInterval(t);
    };
  }, [steady, off]);
  const pick = useCallback((s: Show) => {
    localStorage.setItem(KEY, JSON.stringify({ show: s, until: stretch() }));
    setShow(s);
  }, []);
  return [show, pick];
}
