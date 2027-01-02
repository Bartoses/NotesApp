"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { createNote } from "@/lib/brain";
import { readPicture } from "@/lib/images";
import { buildIndex, guess } from "@/lib/live";
import type { Area, Item, Note, Priority, Project } from "@/lib/types";
import type { useDictation } from "./hooks";
import { Levels } from "./Todos";
import { Icon } from "./icons";
import { useKeyboard } from "./useKeyboard";

export interface Draft {
  text: string;
  spoken: boolean;
  image?: boolean; // some of it was read from a picture
  picked: string[]; // projects the user chose
  removed: string[]; // guesses the user rejected
  area?: Area;
  priority?: Priority; // for every to-do in this note; without it SB decides
}
export const EMPTY_DRAFT: Draft = { text: "", spoken: false, picked: [], removed: [] };

/** Full-screen note. The draft lives in the page, so closing never loses anything. */
export function Composer({
  draft,
  setDraft,
  dict,
  projects,
  items,
  notes,
  online,
  onClose,
  onSaved,
}: {
  draft: Draft;
  setDraft: (d: Draft | ((old: Draft) => Draft)) => void;
  dict: ReturnType<typeof useDictation>;
  projects: Project[];
  items: Item[];
  notes: Note[];
  online: boolean;
  onClose: () => void;
  onSaved: (msg: string, calendar?: string) => void; // what to open next: the dates found in a picture, or the form if that was asked for
}) {
  const [picking, setPicking] = useState(false);
  const [reading, setReading] = useState(""); // what SB is doing with the pictures
  const [problem, setProblem] = useState("");
  const [pics, setPics] = useState<string[]>([]); // shown while checking the text, never saved
  const [large, setLarge] = useState<string | null>(null);
  const urls = useRef<string[]>([]);
  useEffect(() => () => urls.current.forEach((u) => URL.revokeObjectURL(u)), []);
  const room = useKeyboard();
  const files = useRef<HTMLInputElement>(null);
  const saving = useRef(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const index = useMemo(() => buildIndex(projects, items, notes), [projects, items, notes]);
  const live = draft.text + (dict.interim ? ` ${dict.interim}` : "");
  const deferred = useDeferredValue(live);
  const g = useMemo(() => guess(deferred, index), [deferred, index]);

  const picked = projects.filter((p) => draft.picked.includes(p.id));
  const guessed = g.projects.filter((p) => !draft.picked.includes(p.id) && !draft.removed.includes(p.id));
  const themes = [...picked, ...guessed];
  const shownArea = draft.area ?? themes[0]?.area;

  useEffect(() => {
    if (!dict.listening) area.current?.focus();
    // Only when the note opens.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (dict.listening && area.current) area.current.scrollTop = area.current.scrollHeight;
  }, [live, dict.listening]);

  async function addPictures(list: File[]) {
    const pics = list.filter((f) => f.type.startsWith("image/")).slice(0, 10);
    if (reading || !list.length) return;
    setProblem(pics.length ? "" : "SB can only read pictures here.");
    const problems: string[] = [];
    for (const [n, pic] of pics.entries()) {
      setReading(pics.length > 1 ? `Reading picture ${n + 1} of ${pics.length}…` : "Reading your picture…");
      try {
        const text = await readPicture(pic);
        // Personal unless the user says otherwise, so a private screenshot never reaches the work assistant.
        setDraft((d) => ({ ...d, text: [d.text.trimEnd(), text].filter(Boolean).join("\n\n"), image: true, area: d.area ?? "personal" }));
        const url = URL.createObjectURL(pic);
        urls.current.push(url);
        setPics((l) => [...l, url]);
      } catch (e) {
        problems.push(e instanceof Error ? e.message : "SB couldn't read that picture.");
      }
    }
    setReading("");
    setProblem([...new Set(problems)].join(" "));
  }

  async function save(toCalendar = false) {
    const text = live.trim();
    if (!text || reading || saving.current) return;
    saving.current = true;
    if (dict.listening) dict.cancel(); // the words still being heard are already in `text`
    try {
      const pinned = draft.picked.length || draft.area || draft.priority ? { projects: draft.picked, area: draft.area, priority: draft.priority } : undefined;
      const { note, removed } = await createNote(text, draft.image ? "image" : draft.spoken ? "dictated" : "typed", undefined, undefined, { projects: themes.map((p) => p.id), area: shownArea, pinned });
      setDraft(EMPTY_DRAFT);
      let msg = online ? "Saved. SB is pulling out your to-dos." : "Saved on this phone. SB will organize it when you're back online.";
      if (removed.length) msg += ` Removed ${removed.length} secret${removed.length > 1 ? "s" : ""} (${[...new Set(removed.map((r) => r.label))].join(", ")}). Replace them if they were real.`;
      onSaved(msg, draft.image ? `found:${note.id}` : toCalendar ? `note:${note.id}` : undefined);
    } finally {
      saving.current = false;
    }
  }

  const toggle = (p: Project) =>
    setDraft((d) =>
      d.picked.includes(p.id)
        ? { ...d, picked: d.picked.filter((x) => x !== p.id), removed: [...d.removed, p.id] }
        : { ...d, picked: [...d.picked, p.id], removed: d.removed.filter((x) => x !== p.id) },
    );

  return (
    <div
      className={room ? "composer typing" : "composer"}
      style={room ?? undefined}
      role="dialog"
      aria-label="New note"
      onDragOver={(e) => e.dataTransfer.types.includes("Files") && e.preventDefault()}
      onDrop={(e) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        void addPictures([...e.dataTransfer.files]);
      }}
    >
      <header className="top">
        <button className="icon-btn" onClick={onClose} aria-label="Close, keep draft" type="button">
          <Icon name="close" />
        </button>
        <span className="muted small">{live.trim() ? "Draft saved" : "New note"}</span>
        <button className="primary" onClick={() => save()} disabled={!live.trim() || Boolean(reading)} type="button">
          Save
        </button>
      </header>
      <Levels value={draft.priority} onPick={(p) => setDraft((d) => ({ ...d, priority: d.priority === p ? undefined : p }))} />
      {pics.length > 0 && (
        <div className="read-from">
          {pics.map((u, n) => (
            <button key={u} onClick={() => setLarge(u)} aria-label={`Look at picture ${n + 1}`} type="button">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="" />
            </button>
          ))}
          <span className="small">SB read {pics.length > 1 ? "these pictures" : "this picture"}. Check the text, then save. <span className="kept">Only the text is kept.</span></span>
        </div>
      )}
      {large && (
        <button className="large-pic" autoFocus onKeyDown={(e) => e.key === "Escape" && (e.stopPropagation(), setLarge(null))} onClick={() => setLarge(null)} aria-label="Close the picture" type="button">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={large} alt="The picture SB read" />
        </button>
      )}
      <textarea
        ref={area}
        value={live}
        readOnly={Boolean(dict.interim)}
        onChange={(e) => {
          const text = e.target.value;
          setDraft((d) => ({ ...d, text }));
        }}
        placeholder={dict.listening ? "Listening…" : "What's on your mind? You can also say what's done."}
        aria-label="Note"
        onPaste={(e) => {
          const pics = [...e.clipboardData.files].filter((f) => f.type.startsWith("image/"));
          if (!pics.length || e.clipboardData.getData("text/plain")) return; // copied text often brings a picture of itself
          e.preventDefault();
          void addPictures(pics);
        }}
        onKeyDown={(e) => {
          if ((e.metaKey || e.ctrlKey) && e.key === "Enter") save();
          if (e.key === "Escape") onClose();
        }}
      />
      {picking && (
        <div className="picker">
          {(["personal", "work"] as const).map((a) => (
            <div key={a}>
              <b className="small">{a === "work" ? "Work" : "Personal"}</b>
              <div className="chips">
                {projects
                  .filter((p) => p.area === a)
                  .map((p) => (
                    <button key={p.id} className={`theme ${draft.picked.includes(p.id) ? "on" : ""}`} onClick={() => toggle(p)} type="button">
                      <i className="dot" style={{ background: p.color }} />
                      {p.name}
                    </button>
                  ))}
                {!projects.some((p) => p.area === a) && <span className="muted small">None yet</span>}
              </div>
            </div>
          ))}
        </div>
      )}
      <div className="themes" aria-live="polite">
        <button
          className={`theme ${draft.area ? "on" : ""}`}
          onClick={() => setDraft((d) => ({ ...d, area: shownArea === "work" ? "personal" : "work" }))}
          title="Switch between work and personal"
          type="button"
        >
          {shownArea ? (shownArea === "work" ? "Work" : "Personal") : "Work or personal?"}
        </button>
        {themes.map((p) => (
          <button key={p.id} className={`theme ${draft.picked.includes(p.id) ? "on" : ""}`} onClick={() => toggle(p)} type="button">
            <i className="dot" style={{ background: p.color }} />
            {p.name}
          </button>
        ))}
        {g.people.map((p) => (
          <span key={p} className="theme plain">
            @{p}
          </span>
        ))}
        <button className="theme" onClick={() => setPicking(!picking)} aria-expanded={picking} type="button">
          <Icon name={picking ? "close" : "plus"} size={16} /> {picking ? "Done" : "Project"}
        </button>
      </div>
      <div className="composer-foot">
        <input
          ref={files}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void addPictures([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
        <div className="foot-buttons">
        <button className="photo" onClick={() => files.current?.click()} disabled={Boolean(reading)} aria-label="Add a picture" type="button">
          <Icon name="image" size={24} />
        </button>
        {dict.supported && <button className={`mic ${dict.listening ? "on" : ""}`} onClick={dict.toggle} aria-label={dict.listening ? "Stop dictation" : "Start dictation"} type="button">
          <Icon name={dict.listening ? "stop" : "mic"} size={28} />
        </button>}
        <button className="photo to-calendar" onClick={() => save(true)} disabled={!live.trim() || Boolean(reading)} aria-label="Save and add to calendar" type="button">
          <Icon name="calendar" size={24} />
        </button>
        </div>
        <span className="muted small" role="status">{reading ? <span className="pulse">{reading}</span> : problem ? problem : draft.image && !pics.length && !dict.listening ? "Check the text, then save." : dict.listening ? "Listening. Tap to stop." : dict.problem || (dict.supported ? "Talk, add a picture, or put it in your calendar" : "Use the mic on your keyboard to talk")}</span>
      </div>
    </div>
  );
}
