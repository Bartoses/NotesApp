"use client";
import { googleCalendarUrl, icsFile, mailtoUrl } from "@/lib/calendar";
import { db } from "@/lib/db";
import type { Project, Suggestion } from "@/lib/types";

export function Review({
  suggestions,
  projects,
  reload,
  onOpenProject,
  onOpenNote,
}: {
  suggestions: Suggestion[];
  projects: Project[];
  reload: () => void;
  onOpenProject: (id: string) => void;
  onOpenNote: (id: string) => void;
}) {
  const pending = suggestions.filter((s) => s.status === "pending").sort((a, b) => (a.date ?? "9").localeCompare(b.date ?? "9"));
  const newProjects = projects.filter((p) => p.isNew);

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
      <h2>Needs your OK</h2>
      <p className="muted small">SB never acts on its own. Approve a suggestion to open it pre-filled in Google Calendar or your email app; nothing is sent or saved until you confirm there.</p>
      {pending.length === 0 && newProjects.length === 0 && <p className="empty">All clear.</p>}
      {pending.map((s) => (
        <div key={s.id} className="card suggestion">
          <div className="row-between">
            <strong>
              {s.kind === "calendar_event" ? "📅 " : "✉️ "}
              {s.title}
            </strong>
            {s.date && (
              <span className="due">
                {s.date}
                {s.time ? ` ${s.time}` : ""}
              </span>
            )}
          </div>
          {s.to && <div className="muted small">To: {s.to}</div>}
          <p className="pre">{s.details}</p>
          <div className="row wrap">
            {s.kind === "calendar_event" ? (
              <>
                <a className="btn primary" href={googleCalendarUrl(s)} target="_blank" rel="noreferrer" onClick={() => setStatus(s, "approved")}>
                  Add to Google Calendar
                </a>
                <button onClick={() => (downloadIcs(s), setStatus(s, "approved"))} type="button">
                  Apple Calendar (.ics)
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
            <button onClick={() => onOpenNote(s.noteId)} type="button">
              Source note
            </button>
            <button className="ghost" onClick={() => setStatus(s, "rejected")} type="button">
              Dismiss
            </button>
          </div>
        </div>
      ))}
      {newProjects.length > 0 && (
        <section>
          <div className="row-between">
            <h3>New projects SB created</h3>
            <button className="small" onClick={keepAll} type="button">
              Keep all
            </button>
          </div>
          {newProjects.map((p) => (
            <button key={p.id} className="project-row card" onClick={() => onOpenProject(p.id)} type="button">
              <span className="dot" style={{ background: p.color }} />
              <div className="grow">
                <strong>{p.name}</strong> <span className="tag">{p.area}</span>
                {p.description && <div className="muted small">{p.description}</div>}
              </div>
              <span className="muted">Review →</span>
            </button>
          ))}
        </section>
      )}
    </div>
  );
}
