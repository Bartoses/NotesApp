"use client";
import { useState } from "react";
import { asOf, dueLabel, type Card } from "@/lib/cards";

/** The user's other pages as small tiles, most urgent first; tapping one opens it. */
export function Cards({ cards, today }: { cards: Card[]; today: string }) {
  const [all, setAll] = useState(false);
  if (!cards.length) return null;
  const few = Math.max(4, cards.filter((c) => c.urgent).length); // urgent ones are never tucked away
  return (
    <section className="pages">
      <div className="row-between">
        <h2>My pages</h2>
        {cards.length > few && (
          <button className="link" onClick={() => setAll(!all)} type="button">
            {all ? "Show fewer" : `Show all ${cards.length}`}
          </button>
        )}
      </div>
      <div className="tiles">
        {cards.slice(0, all ? undefined : few).map((c) => {
          const old = asOf(c);
          return (
            <a key={c.id} className={`page-card ${c.urgent ? "urgent" : ""}`} href={c.url} target="_blank" rel="noopener noreferrer">
              <b>{c.title}</b>
              {c.value && <span className={`page-card-value ${c.tone ?? ""}`}>{c.value}</span>}
              {c.detail && <span className="page-card-detail">{c.detail}</span>}
              {(c.due || c.urgent) && <span className="page-card-due">{c.due ? dueLabel(c.due, today) : "Urgent"}</span>}
              {old && <span className="muted">{old}</span>}
            </a>
          );
        })}
      </div>
    </section>
  );
}
