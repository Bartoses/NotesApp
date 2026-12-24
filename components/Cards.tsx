import { asOf, dueLabel, type Card } from "@/lib/cards";

/** A short list of the user's other pages; tapping one opens it. */
export function Cards({ title, cards, today }: { title: string; cards: Card[]; today: string }) {
  if (!cards.length) return null;
  return (
    <section>
      <h2>{title}</h2>
      {cards.map((c) => {
        const old = asOf(c);
        return (
          <a key={c.id} className="page-card" href={c.url} target="_blank" rel="noopener noreferrer">
            <span className="grow">
              <b>{c.title}</b>
              <span className="page-card-sub">
                {c.detail && <span>{c.detail}</span>}
                {c.due && <span className={c.due <= today ? "due" : ""}>{dueLabel(c.due, today)}</span>}
                {old && <span>{old}</span>}
              </span>
            </span>
            {c.value && <span className={`page-card-value ${c.tone ?? ""}`}>{c.value}</span>}
          </a>
        );
      })}
    </section>
  );
}
