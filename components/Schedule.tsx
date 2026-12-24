"use client";
import { useState } from "react";
import { Icon } from "./icons";
import { Paged } from "./Paged";
import { createNote } from "@/lib/brain";
import type { GoogleEmail, GoogleFeed } from "@/lib/google";

/** Recent inbox, read-only. */
export function Schedule({ feed, reload, onMsg }: { feed: GoogleFeed; reload: () => void; onMsg: (m: string) => void }) {
  const [allMail, setAllMail] = useState(false);
  const [added, setAdded] = useState<Set<string>>(new Set());
  if (!feed.accounts.length) return null;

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
    </div>
  );
}
