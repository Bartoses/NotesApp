"use client";
import { useState } from "react";
import { Icon } from "./icons";
import { Paged } from "./Paged";
import { createNote, todayISO } from "@/lib/brain";
import { onDay, timeOf, type GoogleEmail, type GoogleFeed } from "@/lib/google";

/** Today's calendar and recent inbox, read-only. */
export function Schedule({ show, feed, reload, onMsg }: { show: "calendar" | "email"; feed: GoogleFeed; reload: () => void; onMsg: (m: string) => void }) {
  const [day, setDay] = useState(0);
  const [allMail, setAllMail] = useState(false);
  const [added, setAdded] = useState<Set<string>>(new Set());
  if (!feed.accounts.length) return null;

  const days = [0, 1, 2, 3, 4, 5, 6].map((n) => {
    const d = new Date();
    d.setDate(d.getDate() + n);
    return { iso: todayISO(d), label: n === 0 ? "Today" : d.toLocaleDateString([], { weekday: "short", day: "numeric" }) };
  });
  const events = feed.events.filter((e) => onDay(e, days[day].iso));
  const unread = feed.emails.filter((m) => m.unread);
  const mail = allMail ? feed.emails : unread;

  async function add(m: GoogleEmail) {
    setAdded((s) => new Set(s).add(m.id));
    await createNote(
      `Follow up with ${m.from} about their email "${m.subject}" (received ${new Date(m.at).toLocaleDateString()}).\n\nPreview: ${m.snippet}\n\n${m.link}`,
      "email",
    );
    reload();
    onMsg("Added. SB will turn it into a follow-up.");
  }

  return (
    <div className="schedule">
      {show === "calendar" && (
      <section aria-label="Calendar">
        <div className="day-tabs">
          {days.map((d, i) => (
            <button key={d.iso} className={i === day ? "primary" : ""} onClick={() => setDay(i)} type="button">
              {d.label}
            </button>
          ))}
        </div>
        {events.length === 0 && <p className="muted small">Nothing scheduled.</p>}
        <Paged key={day} list={events} label="events">
        {(e) => (
          <a key={e.id} className="event" href={e.link} target="_blank" rel="noreferrer">
            <b>{timeOf(e)}</b>
            <span>
              {e.title}
              {e.location && <span className="muted small"> · {e.location}</span>}
            </span>
          </a>
        )}
        </Paged>
      </section>
      )}
      {show === "email" && (
      <section aria-label="Email">
        {mail.length === 0 && <p className="muted small">No unread email this week.</p>}
        <Paged key={String(allMail)} list={mail} size={5} label="email">
        {(m) => (
          <div key={m.id} className="event">
            <a href={m.link} target="_blank" rel="noreferrer" className="grow">
              <b>{m.from}</b> {m.subject}
            </a>
            <button onClick={() => add(m)} disabled={added.has(m.id)} type="button" aria-label="Add as a follow-up">
              <Icon name={added.has(m.id) ? "check" : "plus"} size={16} />
            </button>
          </div>
        )}
        </Paged>
        {feed.emails.length > unread.length ? (
          <button className="link" onClick={() => setAllMail(!allMail)} type="button">
            {allMail ? "Unread only" : "Include read email"}
          </button>
        ) : null}
      </section>
      )}
    </div>
  );
}
