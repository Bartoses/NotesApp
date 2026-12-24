"use client";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";

const QUERY = "(min-width: 900px)";
/** True when there's room for the side menu next to the page. */
export const useWide = () =>
  useSyncExternalStore(
    (on) => {
      const m = matchMedia(QUERY);
      m.addEventListener("change", on);
      return () => m.removeEventListener("change", on);
    },
    () => matchMedia(QUERY).matches,
    () => false,
  );

/** Something opened or closed by hand, remembered on this device. */
export function useOpen(key: string): [boolean, () => void] {
  const [open, setOpen] = useState(true);
  useEffect(() => setOpen(localStorage.getItem(key) !== "closed"), [key]);
  const flip = useCallback(() => {
    setOpen(!open);
    localStorage.setItem(key, open ? "closed" : "open");
  }, [key, open]);
  return [open, flip];
}
