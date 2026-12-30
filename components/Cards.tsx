"use client";
import { useCallback, useEffect, useState } from "react";
import { keepSeenCards, seenCards, type SeenCards } from "@/lib/brain";
import { asOf, dueLabel, openUrl, type Card } from "@/lib/cards";
import { Icon } from "./icons";

/** Remembers what each page said last time, to point out what's new. */
export function useSeenCards(cards: Card[]) {
  const [seen, setSeen] = useState<SeenCards | null>(null);
  const save = useCallback((list: Card[], old: SeenCards) => {
    const next = { ...old, ...Object.fromEntries(list.map((c) => [c.id, { value: c.value, detail: c.detail }])) };
    setSeen(next);
    void keepSeenCards(next);
  }, []);
  useEffect(() => {
    if (seen || !cards.length) return;
    seenCards().then((s) => (s ? setSeen(s) : save(cards, {}))); // nothing is news the first time
  }, [seen, cards, save]);
  return { seen, look: useCallback((list: Card[]) => seen && save(list, seen), [seen, save]) };
}

function news(c: Card, seen: SeenCards | null) {
  const old = seen?.[c.id];
  const isNew = !!seen && (!old || old.value !== c.value || old.detail !== c.detail);
  return { isNew, was: isNew && old?.value && c.value && old.value !== c.value ? old.value : "" };
}

function PageCard({ c, today, seen, big, onOpen }: { c: Card; today: string; seen: SeenCards | null; big?: boolean; onOpen: () => void }) {
  const { isNew, was } = news(c, seen);
  const old = asOf(c);
  const due = c.due ? dueLabel(c.due, today) : c.urgent ? "Urgent" : "";
  return (
    <a className={`page-card ${c.urgent ? "urgent" : ""} ${big ? "big" : ""}`} href={openUrl(c.url)} target="_blank" rel="noopener noreferrer" onClick={onOpen}>
      <span className="page-card-main">
        <b>{c.title}</b>
        {c.detail && <span className="page-card-detail">{c.detail}</span>}
        {(due || isNew || old) && (
          <span className="page-card-note">
            {due && <span className={c.urgent ? "page-card-due" : ""}>{due}</span>}
            {isNew && <span className="page-card-new">New</span>}
            {old && <span>{old}</span>}
          </span>
        )}
      </span>
      {c.value && (
        <span className="page-card-side">
          <span className={`page-card-value ${c.tone ?? ""}`}>{c.value}</span>
          {was && <span className="page-card-was">was {was}</span>}
        </span>
      )}
    </a>
  );
}

interface Props {
  cards: Card[];
  today: string;
  seen: SeenCards | null;
  onLook: (list: Card[]) => void;
}

/** The user's other pages on Today: one row each, most urgent first; tapping one opens it. */
export function Cards({ cards, today, seen, onLook, room, onAll }: Props & { room: number; onAll: () => void }) {
  if (!cards.length) return null;
  const few = Math.max(room, cards.filter((c) => c.urgent).length); // urgent ones are never tucked away
  return (
    <section className="pages">
      <div className="row-between">
        <h2>My pages</h2>
        <button className="link" onClick={onAll} type="button">
          {cards.length > few ? `All ${cards.length} pages` : "Open"}
          <Icon name="next" size={16} />
        </button>
      </div>
      <div className="page-list">
        {cards.slice(0, few).map((c) => (
          <PageCard key={c.id} c={c} today={today} seen={seen} onOpen={() => onLook([c])} />
        ))}
      </div>
    </section>
  );
}

/** Every page at a glance: what needs the user first, then the rest. */
export function Pages({ cards, today, seen, onLook }: Props) {
  const [before] = useState(seen); // keeps what's new marked while this is open
  useEffect(() => {
    onLook(cards);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cards]);
  const groups: [string, Card[]][] = [
    ["Needs you", cards.filter((c) => c.urgent)],
    ["Everything else", cards.filter((c) => !c.urgent)],
  ];
  const full = groups.filter(([, list]) => list.length);
  return (
    <div className="view all-pages">
      <h1>My pages</h1>
      {!full.length && <p className="empty">Nothing here right now.</p>}
      {full.map(([title, list]) => (
        <section key={title}>
          {full.length > 1 && <h2>{title}</h2>}
          <div className="page-grid">
            {list.map((c) => (
              <PageCard key={c.id} c={c} today={today} seen={before} big onOpen={() => {}} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
