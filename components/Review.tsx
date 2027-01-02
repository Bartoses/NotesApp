"use client";
import { useState } from "react";
import { mailtoUrl } from "@/lib/calendar";
import { db } from "@/lib/db";
import { CheckLine } from "./EventSheet";
import { useCheck } from "./useCalendar";
import { Icon } from "./icons";
import { waitingUpdates } from "@/lib/updates";
import { Paged } from "./Paged";
import { Updates } from "./Updates";
import { guessed, type About } from "@/lib/about";
import { Noticed } from "./About";
import type { GoogleEvent, GoogleFeed } from "@/lib/google";
import type { Item, Project, Suggestion } from "@/lib/types";

function when(s: Suggestion): string {
  if (!s.date) return "No date yet";
  const [y, m, d] = s.date.split("-").map(Number);
  const [hh, mm] = (s.time ?? "0:0").split(":").map(Number);
  const at = new Date(y, m - 1, d, hh, mm);
  const day = at.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return s.time ? `${day}, ${at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : day;
}

/** One tap when all is clear; a warning first when the calendar already has it. */
function EventButtons({ s, all, feed, onAdd, onStatus, onEdit }: { s: Suggestion; all: Suggestion[]; feed: GoogleFeed | null; onAdd: () => Promise<void>; onStatus: (x: Suggestion["status"]) => void; onEdit: () => void }) {
  const check = useCheck(s, all, feed);
  const same = check.state === "done" && check.found?.kind === "same";
  const [adding, setAdding] = useState(false);
  const rest = check.state === "done" ? check.events.filter((e) => e.id !== check.found?.event.id) : [];
  const time = (e: GoogleEvent) => (e.allDay ? "" : `${new Date(e.start).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })} `);
  return (
    <>
      <CheckLine check={check} />
      {rest.length > 0 && !same && <div className="muted small that-day">Also that day: {rest.slice(0, 4).map((e) => `${time(e)}${e.title}`).join(", ")}{rest.length > 4 && ` and ${rest.length - 4} more`}</div>}
      {check.state === "none" ? (
        <button className="primary" onClick={onEdit} type="button">
          Pick a date
        </button>
      ) : check.state === "checking" ? (
        <button className="primary" disabled type="button">
          Checking…
        </button>
      ) : same ? (
        <button className="primary" onClick={() => onStatus("approved")} type="button">
          OK, clear it
        </button>
      ) : (
        <button className="primary" disabled={adding} onClick={() => (setAdding(true), void onAdd().finally(() => setAdding(false)))} type="button">
          {adding ? "Adding…" : "Add to calendar"}
        </button>
      )}
      {check.state !== "none" && (
        <button onClick={onEdit} type="button">
          Edit
        </button>
      )}
      {!same && (
        <button className="ghost" onClick={() => onStatus("rejected")} type="button">
          Dismiss
        </button>
      )}
    </>
  );
}

export function Review({
  suggestions,
  about,
  items,
  projects,
  feed,
  reload,
  onMsg,
  onOpenProject,
  onOpenNote,
  onEvent,
  onAdd,
}: {
  suggestions: Suggestion[];
  about: About[];
  items: Item[];
  projects: Project[];
  feed: GoogleFeed | null;
  reload: () => void;
  onMsg: (m: string) => void;
  onOpenProject: (id: string) => void;
  onOpenNote: (id: string) => void;
  onEvent: (from: string) => void;
  onAdd: (s: Suggestion) => Promise<void>;
}) {
  const pending = suggestions.filter((s) => s.status === "pending" && s.kind !== "todo_update").sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
  const unsure = waitingUpdates(suggestions, items);
  const made = suggestions.filter((s) => s.kind === "todo_update" && s.status === "approved" && s.createdAt > Date.now() - 7 * 86400000).sort((a, b) => b.createdAt - a.createdAt);
  const newProjects = projects.filter((p) => p.isNew);


  async function setStatus(s: Suggestion, status: Suggestion["status"]) {
    await (await db()).put("suggestions", { ...s, status });
    reload();
  }
  async function keepAll() {
    const d = await db();
    for (const p of newProjects) await d.put("projects", { ...p, isNew: false });
    reload();
  }

  return (
    <div className="view">
      <h1>Review</h1>
      {pending.length + newProjects.length + unsure.length + made.length + about.filter(guessed).length === 0 && <p className="empty">All clear.</p>}
      {unsure.length > 0 && (
        <section>
          <h2>Did you mean these?</h2>
          <Updates list={unsure} reload={reload} onMsg={onMsg} onOpenNote={onOpenNote} />
        </section>
      )}
      <Noticed about={about} reload={reload} />
      {made.length > 0 && (
        <section>
          <h2>Recent changes</h2>
          <Updates list={made} reload={reload} onMsg={onMsg} onOpenNote={onOpenNote} />
        </section>
      )}
      {pending.length > 0 && <h2>Events and emails</h2>}
      <Paged list={pending} size={2} label="suggestions">
      {(s) => (
        <div key={s.id} className="card suggestion">
          <div className="when">
            <Icon name={s.kind === "calendar_event" ? "calendar" : "mail"} size={16} />
            {s.kind === "email_draft" ? "Email draft" : when(s)}
          </div>
          <h2>{s.title}</h2>
          {s.to && <div className="muted small">To: {s.to}</div>}
          {s.location && <div className="muted small">{s.location}</div>}
          <p className="pre details">{s.details}</p>
          <button className="link" onClick={() => onOpenNote(s.noteId)} type="button">
            See the note
          </button>
          <div className="row wrap">
            {s.kind === "calendar_event" ? (
              <EventButtons s={s} all={suggestions} feed={feed} onAdd={() => onAdd(s)} onStatus={(x) => setStatus(s, x)} onEdit={() => onEvent(`suggestion:${s.id}`)} />
            ) : (
              <>
                <a className="btn primary" href={mailtoUrl(s)} onClick={() => setStatus(s, "approved")}>
                  Open email draft
                </a>
                <button onClick={() => navigator.clipboard.writeText(s.details)} type="button">
                  Copy text
                </button>
              </>
            )}
            {s.kind !== "calendar_event" && (
              <button className="ghost" onClick={() => setStatus(s, "rejected")} type="button">
                Dismiss
              </button>
            )}
          </div>
        </div>
      )}
      </Paged>
      {newProjects.length > 0 && (
        <section>
          <div className="row-between">
            <h2>New projects</h2>
            <button className="small" onClick={keepAll} type="button">
              Keep all
            </button>
          </div>
          <Paged list={newProjects} size={4} label="projects">
          {(p) => (
            <button key={p.id} className="project-row" onClick={() => onOpenProject(p.id)} type="button">
              <span className="dot" style={{ background: p.color }} />
              <div className="grow">
                <strong>{p.name}</strong> <span className="tag">{p.area}</span>
              </div>
              <span className="muted"><Icon name="next" size={16} /></span>
            </button>
          )}
          </Paged>
        </section>
      )}
    </div>
  );
}
