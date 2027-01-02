"use client";
import { useEffect, useState, type CSSProperties } from "react";

/** An iPhone's keyboard covers the page without resizing it. This gives the part that can still be seen while it's open. */
export function useKeyboard(): CSSProperties | null {
  const [room, setRoom] = useState<CSSProperties | null>(null);
  useEffect(() => {
    const v = window.visualViewport;
    if (!v) return;
    // Pinching to zoom shrinks it too, but isn't a keyboard.
    const look = () => setRoom(v.scale < 1.05 && window.innerHeight - v.height > 140 ? { height: v.height, top: v.offsetTop, bottom: "auto" } : null);
    look();
    v.addEventListener("resize", look);
    v.addEventListener("scroll", look);
    return () => {
      v.removeEventListener("resize", look);
      v.removeEventListener("scroll", look);
    };
  }, []);
  return room;
}
