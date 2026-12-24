"use client";
import { useEffect, useRef, useState } from "react";

const TEN_MINUTES = 600000;

/** Reloads an open copy of SB when a newer version is live, but only while nothing is going on. */
export function useFreshVersion(idle: boolean) {
  const [newer, setNewer] = useState<string | null>(null);
  const checked = useRef(0);
  useEffect(() => {
    const check = async (maxAge: number) => {
      if (document.visibilityState !== "visible" || !navigator.onLine || Date.now() - checked.current < maxAge) return;
      checked.current = Date.now();
      try {
        const res = await fetch("/api/version", { cache: "no-store" });
        const { build } = (await res.json()) as { build?: string };
        if (res.ok && build && build !== process.env.SB_BUILD) setNewer(build);
      } catch {
        /* try again later */
      }
    };
    const seen = () => check(15000);
    seen();
    document.addEventListener("visibilitychange", seen);
    window.addEventListener("pageshow", seen);
    const t = setInterval(() => check(TEN_MINUTES), 60000);
    return () => {
      document.removeEventListener("visibilitychange", seen);
      window.removeEventListener("pageshow", seen);
      clearInterval(t);
    };
  }, []);
  useEffect(() => {
    if (!newer || !idle || sessionStorage.getItem("sb-updated-to") === newer) return; // once per version, so it can never loop
    const t = setTimeout(() => {
      sessionStorage.setItem("sb-updated-to", newer);
      location.reload();
    }, 800);
    return () => clearTimeout(t);
  }, [newer, idle]);
}
