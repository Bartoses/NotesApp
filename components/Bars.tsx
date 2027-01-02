"use client";

/** Scrolls something into view, without the movement for people who turned motion off. */
export const glideTo = (el: Element | null, block: ScrollLogicalPosition) => el?.scrollIntoView({ block, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });

export interface Bar {
  key: string;
  name: string; // under the bar
  note?: string; // smaller, under the name
  label: string; // the number on top
  says: string; // the whole bar in words, for screen readers and on hover
  still?: boolean; // nothing more to show, so not a button to press
  parts: { value: number; tone: "base" | "new" | "todo" }[]; // bottom first
}

/** Columns from one baseline. Each is a button, so a tap can show more. `top` keeps the scale honest when the data changes. */
export function Bars({ bars, top, picked, onPick, tall }: { bars: Bar[]; top: number; picked?: string; onPick: (key: string) => void; tall?: boolean }) {
  return (
    <div className={`bars${tall ? " tall" : ""}`}>
      {bars.map((b) => (
        <button key={b.key} type="button" disabled={b.still} aria-label={b.says} title={b.says} aria-pressed={picked === undefined ? undefined : picked === b.key} onClick={() => onPick(b.key)}>
          <span className="bar-plot">
            <b>{b.label}</b>
            {[...b.parts].reverse().map((p) => p.value > 0 && <i key={p.tone} className={p.tone} style={{ height: `${Math.min(1, p.value / top) * 100}%` }} />)}
          </span>
          <span className="bar-name">{b.name}</span>
          {b.note && <small>{b.note}</small>}
        </button>
      ))}
    </div>
  );
}
