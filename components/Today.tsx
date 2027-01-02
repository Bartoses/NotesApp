"use client";
import { useRef, useState, type ReactNode } from "react";
import { todayISO } from "@/lib/brain";
import type { Card } from "@/lib/cards";
import { focusList, headline } from "@/lib/focus";
import { onDay, type GoogleFeed } from "@/lib/google";
import type { Item, Note, Project } from "@/lib/types";
import { ahead, inches, storm, weatherLine, type Weather } from "@/lib/weather";
import { Icon } from "./icons";
import { NoteRow } from "./Notes";
import { EventRow, fmtDue, ItemRow, PRIORITY_LABEL, ProjectChip } from "./ui";

type Panel = "email" | "notes";
let lastPanel: Panel | null = null; // still open when you come back to Today

export function Today({
  wide,
  items,
  notes,
  projects,
  feed,
  cards,
  pages,
  off,
  weather,
  onSnow,
  draftText,
  onWrite,
  onToggle,
  onOpenItem,
  onOpenNote,
  onOpenProject,
  onTomorrow,
  other,
  onAllNotes,
  onAllPeople,
  onFocus,
  onUpcoming,
  ideas,
  updated,
  onSeeUpdates,
  email,
  heads,
  onAbout,
}: {
  wide: boolean; // room for two columns
  items: Item[];
  notes: Note[];
  projects: Project[];
  feed: GoogleFeed | null;
  cards: Card[];
  pages: ReactNode;
  off: { back: string; onWork: (() => void) | null } | null; // a day off work
  weather: Weather | null;
  onSnow: () => void;
  draftText: string;
  onWrite: () => void;
  onToggle: (i: Item) => void;
  onOpenItem: (i: Item) => void;
  onOpenNote: (id: string) => void;
  onOpenProject: (id: string) => void;
  onTomorrow: (i: Item) => void;
  other: { name: string; count: number; onShow: () => void } | null; // what the other half of life has waiting
  onAllNotes: () => void;
  onAllPeople: () => void;
  onFocus: () => void;
  onUpcoming: () => void;
  ideas: number; // times suggested in My week
  updated: number; // to-dos changed by a note since you last looked
  onSeeUpdates: () => void;
  email: ReactNode;
  heads: ReactNode;
  onAbout: (() => void) | null; // until SB knows something about the user
}) {
  const [panel, setPanel] = useState(lastPanel);
  const panels = useRef<HTMLDivElement>(null);
  const open = (p: Panel | null) => {
    lastPanel = p;
    setPanel(p);
    if (p) requestAnimationFrame(() => panels.current?.scrollIntoView({ block: "start", behavior: "smooth" }));
  };
  const pmap = new Map(projects.map((p) => [p.id, p]));
  const today = todayISO();
  const now = Date.now();

  const coming = weather && now - weather.at < 18 * 3600000 ? storm(weather) : null;
  const fall = coming ? ahead(coming.place.days).slice(0, 3) : [];
  const snow = weather && now - weather.at < 18 * 3600000 ? weatherLine(weather) : null;
  const focus = focusList(items, today);
  const events = (feed?.events.filter((e) => !e.off && onDay(e, today) && (e.allDay || Date.parse(e.end) > now)) ?? []).sort((a, b) => Number(b.allDay) - Number(a.allDay) || Date.parse(a.start) - Date.parse(b.start));
  const calendar = events.length > (wide ? 5 : 3) ? events.slice(0, wide ? 4 : 2) : events;
  const shown = wide ? 8 : 5; // to-dos on this screen, with the ones in Do now
  const waiting = new Set(items.filter((i) => i.status === "open" && !i.someday && i.type === "follow_up" && i.person).map((i) => i.person)).size;
  // On weekdays, family and home come after work: their own list, second until 5 and first from then on.
  const clock = new Date();
  const weekday = !off && clock.getDay() > 0 && clock.getDay() < 6;
  const nmap = new Map(notes.map((n) => [n.id, n]));
  const evening = (i: Item) => weekday && ((i.projectId && pmap.get(i.projectId)?.area) || nmap.get(i.noteId)?.area) === "personal";
  const lists = [
    { title: "Next up", items: focus.filter((i) => !evening(i)) },
    { title: "This evening", items: focus.filter(evening) },
  ];
  if (clock.getHours() >= 17) lists.reverse();
  // The top three from one list go in Do now, the first with its actions.
  const [first, ...then] = lists.find((l) => l.items.length)?.items.slice(0, 3) ?? [];
  for (const l of lists) l.items = l.items.filter((i) => i !== first && !then.includes(i));
  const room = shown - 1 - then.length;
  const second = Math.max(Math.min(2, lists[1].items.length), room - lists[0].items.length);
  lists[0].items = wide ? lists[0].items.slice(0, room - second) : []; // on a phone, the full list is one tap away
  lists[1].items = lists[1].items.slice(0, second);
  const sections = lists.filter((l) => l.items.length);
  const firstDue = first && fmtDue(first.due);
  const pressing = first && (first.priority === "highest" || first.priority === "high" || (!!first.due && first.due <= today));

  const google = !!feed?.accounts.length;
  const pills: [Panel, string, number][] = [
    ...(google ? ([["email", "Email", feed.emails.filter((m) => m.unread).length]] as [Panel, string, number][]) : []),
    ...(notes.length ? ([["notes", "Recent notes", 0]] as [Panel, string, number][]) : []),
  ];

  const pagesFirst = cards.some((c) => c.urgent);
  const row = (i: Item) => (
    <ItemRow key={i.id} item={i} project={i.projectId ? pmap.get(i.projectId) : undefined} onToggle={() => onToggle(i)} onOpen={() => onOpenItem(i)} onOpenProject={i.projectId ? () => onOpenProject(i.projectId!) : undefined} />
  );

  const doNow = (
    <>
      {first && (
        <section className="do-now" aria-label={pressing ? "Do now" : "Good next step"}>
          <div className="do-now-top">
            <span className="do-now-label">{pressing ? "Do now" : "Good next step"}</span>
            {focus.length > 1 && (
              <button className="link" onClick={onFocus} type="button">
                See all {focus.length} <Icon name="next" size={16} />
              </button>
            )}
          </div>
          <button className="do-now-text" onClick={() => onOpenItem(first)} type="button">
            {first.text}
          </button>
          <div className="item-meta">
            {firstDue && <span className={firstDue.cls}>{firstDue.label}</span>}
            {!(first.due && first.due <= today) && (first.priority === "highest" || first.priority === "high") && <span>{PRIORITY_LABEL[first.priority]} priority</span>}
            {first.person && !first.text.toLowerCase().includes(first.person.toLowerCase()) && <span>@{first.person}</span>}
            <ProjectChip p={first.projectId ? pmap.get(first.projectId) : undefined} onClick={() => onOpenProject(first.projectId!)} />
          </div>
          <div className="do-now-row">
            <button className="primary" onClick={() => onToggle(first)} type="button">
              <Icon name="check" size={16} /> Done
            </button>
            <button onClick={() => onTomorrow(first)} type="button">
              Tomorrow
            </button>
            <button onClick={() => onOpenItem(first)} type="button">
              More
            </button>
          </div>
          {then.length > 0 && <div className="do-then">{then.map(row)}</div>}
        </section>
      )}
    </>
  );
  const toWeek = (
    <button className="link" onClick={onUpcoming} type="button">
      {events.length > calendar.length ? `${events.length - calendar.length} more today. ` : events.length || wide ? "" : "Nothing else in your calendar today. "}
      My week{ideas > 0 && `: ${ideas} suggested time${ideas > 1 ? "s" : ""}`}
      <Icon name="next" size={16} />
    </button>
  );
  const day = google && (
    <section className="day-box" aria-label="Calendar">
      {wide && (
        <div className="row-between">
          <h2>Calendar</h2>
          {toWeek}
        </div>
      )}
      <div className="day-card">
        {calendar.map((e) => (
          <EventRow key={e.id} e={e} now={!e.allDay && Date.parse(e.start) <= now} />
        ))}
        {wide ? !events.length && <p className="muted">Nothing else in your calendar today.</p> : toWeek}
        {feed.errors.map((e) => (
          <p key={e} className="small danger">
            {e}
          </p>
        ))}
      </div>
    </section>
  );
  const noticed = (
    <>
      {heads}
      {onAbout && (
        <button className="updated invite" onClick={onAbout} type="button">
          <b className="grow">Help SB get to know you</b>
          <Icon name="next" size={16} />
        </button>
      )}
    </>
  );
  const nextUp = (
    <>
      {sections.map((l) => (
        <section key={l.title} className="next-up">
          <h2>{l.title}</h2>
          {l.items.map(row)}
        </section>
      ))}
    </>
  );
  const more = (
    <>
      {weather && (
        <button className="next-event weather" onClick={onSnow} type="button">
          <Icon name="snow" />
          <span className="grow">
            <span className="muted small">{snow ? snow.when : "Snow"}</span>
            <b>{snow?.text ?? "See the forecast"}</b>
            {coming && (
              <span className="storm">
                <span className="hero">
                  <strong>{inches(coming.snow)}</strong>
                  <em>
                    new at {coming.place.name}
                    <span>next 3 days</span>
                  </em>
                </span>
                <span className="storm-bars" aria-hidden>
                  {fall.map((d) => (
                    <i key={d.date} className="new" style={{ height: `${((d.snow ?? 0) / Math.max(...fall.map((x) => x.snow ?? 0))) * 100}%` }} />
                  ))}
                </span>
              </span>
            )}
          </span>
          <Icon name="next" size={16} />
        </button>
      )}

      <section>
      <div className="chips" ref={panels}>
        {waiting > 0 && (
          <button className="pill" onClick={onAllPeople} type="button">
            Waiting on <b>{waiting}</b>
          </button>
        )}
        {pills.map(([id, label, n]) => (
          <button key={id} className="pill" aria-expanded={panel === id} onClick={() => open(panel === id ? null : id)} type="button">
            {label} {!!n && <b>{n}</b>}
          </button>
        ))}
      </div>
      {panel === "notes" ? (
        <div className="notes">
          {notes.slice(0, 5).map((n) => (
            <NoteRow key={n.id} note={n} projects={pmap} onOpen={() => onOpenNote(n.id)} />
          ))}
          {notes.length > 5 && (
            <button className="link" onClick={onAllNotes} type="button">
              All notes
            </button>
          )}
        </div>
      ) : (
        panel && email
      )}
      </section>
    </>
  );

  return (
    <div className="view home">
      <p className="home-date">{new Date().toLocaleDateString(undefined, { weekday: "long", month: "long", day: "numeric" })}</p>
      <h1>{headline(focus, today, cards)}</h1>
      {off && (
        <p className="home-off">
          You&apos;re off work{off.back}.{" "}
          {off.onWork && (
            <button className="link" onClick={off.onWork} type="button">
              See work anyway
            </button>
          )}
        </p>
      )}
      {other && (
        <button className="link home-other" onClick={other.onShow} type="button">
          {other.count} {other.count === 1 ? "needs" : "need"} attention in {other.name} <Icon name="next" size={16} />
        </button>
      )}

      {updated > 0 && (
        <button className="updated" onClick={onSeeUpdates} type="button">
          <Icon name="check" size={16} />
          <span className="grow">{updated === 1 ? "1 to-do update" : `${updated} to-do updates`}</span>
          <b>Check</b>
        </button>
      )}

      {!wide && (
        <button className="write" onClick={onWrite} type="button">
        {draftText ? (
          <>
            <b>Draft</b> <span className="clip">{draftText}</span>
          </>
        ) : (
          <>
            <Icon name="plus" size={20} /> Write a note
          </>
        )}
      </button>
      )}
      {wide ? (
        <div className="home-cols">
          <div>
            {day}
            {doNow}
            {nextUp}
          </div>
          <div className="home-aside">
            {pagesFirst && pages}
            {noticed}
            {!pagesFirst && pages}
            {more}
          </div>
        </div>
      ) : (
        <>
          {day}
          {doNow}
          {noticed}
          {pagesFirst && pages}
          {nextUp}
          {!pagesFirst && pages}
          {more}
        </>
      )}
      {notes.length === 0 && <p className="empty">Tap the mic and say what&apos;s on your mind. SB sorts it into projects, to-dos and people to follow up with.</p>}
    </div>
  );
}
