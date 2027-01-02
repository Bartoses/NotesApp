"use client";
import { googleCalendarUrl, icsFile, mailtoUrl, sameTime } from "@/lib/calendar";
import { db } from "@/lib/db";
import { Icon } from "./icons";
import { waitingUpdates } from "@/lib/updates";
import { Paged } from "./Paged";
import { Updates } from "./Updates";
import { guessed, type About } from "@/lib/about";
import { Noticed } from "./About";
import type { GoogleFeed } from "@/lib/google";
import type { Item, Project, Suggestion } from "@/lib/types";

function when(s: Suggestion): string {
  if (!s.date) return "No date yet";
  const [y, m, d] = s.date.split("-").map(Number);
  const [hh, mm] = (s.time ?? "0:0").split(":").map(Number);
  const at = new Date(y, m - 1, d, hh, mm);
  const day = at.toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" });
  return s.time ? `${day}, ${at.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })}` : day;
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
}) {
  const pending = suggestions.filter((s) => s.status === "pending" && s.kind !== "todo_update").sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
  const unsure = waitingUpdates(suggestions, items);
  const made = suggestions.filter((s) => s.kind === "todo_update" && s.status === "approved" && s.createdAt > Date.now() - 7 * 86400000).sort((a, b) => b.createdAt - a.createdAt);
  const newProjects = projects.filter((p) => p.isNew);

  const taken = (s: Suggestion) => (s.kind === "calendar_event" ? sameTime(s, feed?.events ?? []) : undefined);

  async function setStatus(s: Suggestion, status: Suggestion["status"]) {
    await (await db()).put("suggestions", { ...s, status });
    reload();
  }
  function downloadIcs(s: Suggestion) {
    const blob = new Blob([icsFile(s)], { type: "text/calendar" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${s.title.replace(/[^\w\- ]/g, "").slice(0, 40) || "event"}.ics`;
    a.click();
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
          {taken(s) && <div className="small taken">Already in your calendar at that time: {taken(s)!.title}</div>}
          <p className="pre details">{s.details}</p>
          <button className="link" onClick={() => onOpenNote(s.noteId)} type="button">
            See the note
          </button>
          <div className="row wrap">
            {s.kind === "calendar_event" ? (
              <>
                <a className="btn primary" href={googleCalendarUrl(s)} target="_blank" rel="noreferrer" onClick={() => setStatus(s, "approved")}>
                  Google Calendar
                </a>
                <button onClick={() => (downloadIcs(s), setStatus(s, "approved"))} type="button">
                  Apple Calendar
                </button>
              </>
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
            <button className="ghost" onClick={() => setStatus(s, "rejected")} type="button">
              Dismiss
            </button>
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
