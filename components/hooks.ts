"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "@/lib/db";
import type { About, Head } from "@/lib/about";
import type { Item, Note, Project, Suggestion } from "@/lib/types";
import type { Slot } from "@/lib/week";

export interface BrainData {
  notes: Note[];
  items: Item[];
  projects: Project[];
  suggestions: Suggestion[];
  about: About[];
  heads: Head[];
  slots: Slot[];
  loaded: boolean;
}

export function useBrain() {
  const [data, setData] = useState<BrainData>({ notes: [], items: [], projects: [], suggestions: [], about: [], heads: [], slots: [], loaded: false });
  const reload = useCallback(async () => {
    const d = await db();
    const [notes, items, projects, suggestions, about, heads, slots] = await Promise.all([
      d.getAll("notes"),
      d.getAll("items"),
      d.getAll("projects"),
      d.getAll("suggestions"),
      d.getAll("about"),
      d.getAll("heads"),
      d.getAll("slots"),
    ]);
    notes.sort((a, b) => b.createdAt - a.createdAt);
    projects.sort((a, b) => a.name.localeCompare(b.name));
    setData({ notes, items, projects, suggestions, about, heads, slots, loaded: true });
  }, []);
  useEffect(() => {
    reload();
  }, [reload]);
  return { ...data, reload };
}

export function useOnline() {
  const [online, setOnline] = useState(true);
  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);
    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
    };
  }, []);
  return online;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
type SR = any;

/** Browser speech-to-text. Appends final phrases via onText; shows interim text live. */
export function useDictation(onText: (t: string) => void) {
  const [listening, setListening] = useState(false);
  const [interim, setInterim] = useState("");
  const [supported, setSupported] = useState(true);
  const [problem, setProblem] = useState("");
  const recRef = useRef<SR>(null);
  const wantRef = useRef(false);
  const cbRef = useRef(onText);
  cbRef.current = onText;

  useEffect(() => {
    const Ctor = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Ctor) {
      setSupported(false);
      return;
    }
    const rec: SR = new Ctor();
    rec.continuous = true;
    rec.interimResults = true;
    rec.lang = navigator.language || "en-US";
    rec.onresult = (e: any) => {
      let inter = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const r = e.results[i];
        if (r.isFinal) cbRef.current(r[0].transcript.trim());
        else inter += r[0].transcript;
      }
      setInterim(inter);
    };
    rec.onend = () => {
      setInterim("");
      if (wantRef.current) {
        try {
          rec.start(); // Safari stops after pauses; keep going until the user taps stop
        } catch {
          /* already started */
        }
      } else setListening(false);
    };
    rec.onerror = (e: any) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed" || e.error === "network") {
        wantRef.current = false;
        setListening(false);
        setInterim("");
        setProblem(e.error === "network" ? "Dictation needs a connection. Offline, use the mic on your keyboard." : "The microphone is blocked for SB. Allow it in your phone's settings, or use the mic on your keyboard.");
      }
    };
    recRef.current = rec;
    return () => {
      wantRef.current = false;
      try {
        rec.abort();
      } catch {}
    };
  }, []);

  const toggle = useCallback(() => {
    const rec = recRef.current;
    if (!rec) return;
    if (wantRef.current) {
      wantRef.current = false;
      rec.stop();
      setListening(false);
    } else {
      wantRef.current = true;
      setProblem("");
      try {
        rec.start();
      } catch {}
      setListening(true);
    }
  }, []);

  /** Stops at once and drops anything not yet delivered, so it can't land in the next note. */
  const cancel = useCallback(() => {
    wantRef.current = false;
    setListening(false);
    setInterim("");
    try {
      recRef.current?.abort();
    } catch {}
  }, []);

  return { listening, interim, supported, problem, toggle, cancel };
}
