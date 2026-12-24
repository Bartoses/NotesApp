"use client";
import { useMemo, useState } from "react";
import { exportText, type Brain, type Pick } from "@/lib/export";
import type { Priority } from "@/lib/types";
import { Icon } from "./icons";

/** Picks part of the brain and copies it as short text for another assistant. */
export function Export({ brain, project, level, onBack, onConnect, onMsg }: { brain: Brain; project: string | null; level: Priority | null; onBack: () => void; onConnect: () => void; onMsg: (m: string) => void }) {
  const from = brain.projects.find((p) => p.id === project);
  const [pick, setPick] = useState<Pick>({ area: from?.area ?? "work", level, days: from || level ? null : 7, project, text: false });
  const set = (p: Partial<Pick>) => setPick((old) => ({ ...old, ...p }));
  const { text, todos, notes } = useMemo(() => exportText(brain, pick), [brain, pick]);
  const what = [todos && `${todos} to-do${todos === 1 ? "" : "s"}`, notes && `${notes} note${notes === 1 ? "" : "s"}`].filter(Boolean).join(" and ");

  const row = <T,>(label: string, value: T, options: [T, string][], on: (v: T) => void) => (
    <div className="seg" role="group" aria-label={label}>
      {options.map(([v, name]) => (
        <button key={name} aria-pressed={value === v} onClick={() => on(v)} type="button">
          {name}
        </button>
      ))}
    </div>
  );

  return (
    <div className="view export">
      <button className="link" onClick={onBack} type="button">
        <Icon name="back" size={20} /> Back
      </button>
      <h1>Copy for AI</h1>
      {row<Pick["area"]>("Area", pick.area, [["work", "Work"], ["personal", "Personal"], ["all", "All"]], (area) => set({ area, project: null }))}
      {row<Priority | null>("Priority", pick.level, [["highest", "Highest"], ["high", "High and up"], [null, "All"]], (l) => set({ level: l }))}
      {row<number | null>("Added", pick.days, [[1, "24 hours"], [7, "7 days"], [30, "30 days"], [null, "Any time"]], (days) => set({ days }))}
      <select value={pick.project ?? ""} onChange={(e) => set({ project: e.target.value || null })} aria-label="Project">
        <option value="">All projects</option>
        {brain.projects
          .filter((p) => pick.area === "all" || p.area === pick.area)
          .map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
      </select>
      <label className="export-text">
        <input type="checkbox" checked={pick.text} onChange={(e) => set({ text: e.target.checked })} /> Include the full notes
      </label>
      <pre className="export-preview" tabIndex={0} aria-label="Preview">
        {text}
      </pre>
      <button
        className="primary big"
        disabled={!what}
        onClick={() => navigator.clipboard.writeText(text).then(() => onMsg(`Copied ${what}.`), () => onMsg("Couldn't copy. Press and hold the text instead."))}
        type="button"
      >
        {what ? `Copy ${what}` : "Nothing matches"}
      </button>
      <button className="link" onClick={onConnect} type="button">
        Connect Cursor instead
      </button>
    </div>
  );
}
