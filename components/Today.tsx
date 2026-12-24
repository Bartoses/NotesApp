"use client";
import { useRef, useState, type ReactNode } from "react";
import { todayISO } from "@/lib/brain";
import type { Card } from "@/lib/cards";
import { focusList, headline } from "@/lib/focus";
import { onDay, timeOf, type GoogleFeed } from "@/lib/google";
import type { Item, Note, Project } from "@/lib/types";
import { weatherLine, type Weather } from "@/lib/weather";
import { Cards } from "./Cards";
import { Icon } from "./icons";
import { NoteRow } from "./Notes";
import { ItemRow } from "./ui";

type Panel = "calendar" | "email" | "notes";
let lastPanel: Panel | null = null; // still open when you come back to Today

export function Today({
  items,
  notes,
  projects,
  feed,
  cards,
  weather,
  onSnow,
  draftText,
  onWrite,
  onToggle,
  onOpenItem,
  onOpenNote,
  onOpenProject,
  onOpenPerson,
  onAllNotes,
  onAllPeople,
  onAllTodos,
  updated,
  onSeeUpdates,
  schedule,
}: {
  items: Item[];
  notes: Note[];
  projects: Project[];
  feed: GoogleFeed | null;
  cards: Card[];
  weather: Weather | null;
  onSnow: () => void;
  draftText: string;
  onWrite: () => void;
  onToggle: (i: Item) => void;
  onOpenItem: (i: Item) => void;
  onOpenNote: (id: string) => void;
  onOpenProject: (id: string) => void;
  onOpenPerson: (name: string) => void;
  onAllNotes: () => void;
  onAllPeople: () => void;
  onAllTodos: () => void;
  updated: number; // to-dos changed by a note since you last looked
  onSeeUpdates: () => void;
  schedule: (show: "calendar" | "email") => ReactNode;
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
  const hour = new Date().getHours();

  const snow = weather && now - weather.at < 18 * 3600000 ? weatherLine(weather) : null;
  const focus = focusList(items, today);
  const next = feed?.events.find((e) => !e.allDay && onDay(e, today) && Date.parse(e.end) > now);
  const people = new Map<string, number>();
  for (const i of items) if (i.status === "open" && i.type === "follow_up" && i.person) people.set(i.person, (people.get(i.person) ?? 0) + 1);
  const waiting = [...people].sort((a, b) => b[1] - a[1]);

  const google = !!feed?.accounts.length;
  const pills: [Panel, string, number][] = [
    ...(google ? ([["calendar", "Calendar", 0], ["email", "Email", feed.emails.filter((m) => m.unread).length]] as [Panel, string, number][]) : []),
    ...(notes.length ? ([["notes", "Recent notes", 0]] as [Panel, string, number][]) : []),
  ];

  return (
    <div className="view">
      <h1>{hour < 5 ? "Still up" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening"}, Sean</h1>
      <p className="lead">{headline(focus, today, cards)}</p>

      {updated > 0 && (
        <button className="updated" onClick={onSeeUpdates} type="button">
          <Icon name="check" size={18} />
          <span className="grow">{updated === 1 ? "1 to-do update" : `${updated} to-do updates`} from your notes</span>
          <b>Check</b>
        </button>
      )}

      <Cards cards={cards} today={today} />

      <button className="write" onClick={onWrite} type="button">
        {draftText ? (
          <>
            <b>Draft</b> <span className="clip">{draftText}</span>
          </>
        ) : (
          "Write a note"
        )}
      </button>

      {next && (
        <a className="next-event" href={next.link} target="_blank" rel="noreferrer">
          <i />
          <span className="grow">
            <span className="muted small">
              {Date.parse(next.start) <= now ? "Now" : "Next"}, {timeOf(next)}
            </span>
            <b>{next.title}</b>
          </span>
          <Icon name="next" size={18} />
        </a>
      )}

      {feed?.errors.map((e) => (
        <p key={e} className="small danger">
          {e}
        </p>
      ))}
      {focus.length > 0 && (
        <section>
          <h2>Focus</h2>
          {focus.slice(0, 3).map((i) => (
            <ItemRow
              key={i.id}
              item={i}
              project={i.projectId ? pmap.get(i.projectId) : undefined}
              onToggle={() => onToggle(i)}
              onOpen={() => onOpenItem(i)}
              onOpenProject={i.projectId ? () => onOpenProject(i.projectId!) : undefined}
            />
          ))}
          {focus.length > 3 && (
            <button className="link" onClick={onAllTodos} type="button">
              All {focus.length} to-dos
            </button>
          )}
        </section>
      )}

      {weather && (
        <button className="next-event weather" onClick={onSnow} type="button">
          <Icon name="snow" />
          <span className="grow">
            <span className="muted small">{snow ? snow.when : "Snow"}</span>
            <b>{snow?.text ?? "See the forecast"}</b>
          </span>
          <Icon name="next" size={18} />
        </button>
      )}

      {waiting.length > 0 && (
        <section>
          <h2>Waiting on</h2>
          <div className="chips">
            {waiting.slice(0, 4).map(([name, n]) => (
              <button key={name} className="pill" onClick={() => onOpenPerson(name)} type="button">
                {name} {n > 1 && <b>{n}</b>}
              </button>
            ))}
            {waiting.length > 4 && (
              <button className="pill quiet" onClick={onAllPeople} type="button">
                Everyone
              </button>
            )}
          </div>
        </section>
      )}

      <section>
      <div className="chips" ref={panels}>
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
        panel && schedule(panel)
      )}
      </section>
      {notes.length === 0 && <p className="empty">Tap the mic and say what&apos;s on your mind. SB sorts it into projects, to-dos and people to follow up with.</p>}
    </div>
  );
}
