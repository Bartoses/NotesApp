"use client";
import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { createNote } from "@/lib/brain";
import { buildIndex, guess } from "@/lib/live";
import type { Area, Item, Note, Priority, Project } from "@/lib/types";
import type { useDictation } from "./hooks";
import { Levels } from "./Todos";
import { Icon } from "./icons";

export interface Draft {
  text: string;
  spoken: boolean;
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
  onSaved: (msg: string) => void;
}) {
  const [picking, setPicking] = useState(false);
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

  async function save() {
    const text = live.trim();
    if (!text || saving.current) return;
    saving.current = true;
    if (dict.listening) dict.cancel(); // the words still being heard are already in `text`
    try {
      const pinned = draft.picked.length || draft.area || draft.priority ? { projects: draft.picked, area: draft.area, priority: draft.priority } : undefined;
      const { removed } = await createNote(text, draft.spoken ? "dictated" : "typed", undefined, undefined, { projects: themes.map((p) => p.id), area: shownArea, pinned });
      setDraft(EMPTY_DRAFT);
      let msg = online ? "Saved. SB is pulling out your to-dos." : "Saved on this phone. SB will organize it when you're back online.";
      if (removed.length) msg += ` Removed ${removed.length} secret${removed.length > 1 ? "s" : ""} (${[...new Set(removed.map((r) => r.label))].join(", ")}). Replace them if they were real.`;
      onSaved(msg);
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
    <div className="composer" role="dialog" aria-label="New note">
      <header className="top">
        <button className="icon-btn" onClick={onClose} aria-label="Close, keep draft" type="button">
          <Icon name="close" />
        </button>
        <span className="muted small">{live.trim() ? "Draft saved" : "New note"}</span>
        <button className="primary" onClick={save} disabled={!live.trim()} type="button">
          Save
        </button>
      </header>
      <Levels value={draft.priority} onPick={(p) => setDraft((d) => ({ ...d, priority: d.priority === p ? undefined : p }))} />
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
          <Icon name={picking ? "close" : "plus"} size={15} /> {picking ? "Done" : "Project"}
        </button>
      </div>
      <div className="composer-foot">
        {dict.supported && <button className={`mic ${dict.listening ? "on" : ""}`} onClick={dict.toggle} aria-label={dict.listening ? "Stop dictation" : "Start dictation"} type="button">
          <Icon name={dict.listening ? "stop" : "mic"} size={30} />
        </button>}
        <span className="muted small">{dict.listening ? "Listening. Tap to stop." : dict.problem || (dict.supported ? "Tap to talk" : "Use the mic on your keyboard to talk")}</span>
      </div>
    </div>
  );
}
