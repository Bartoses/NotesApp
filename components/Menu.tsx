"use client";
import type { Project } from "@/lib/types";
import { Icon, Mark, type IconName } from "./icons";
import { useOpen } from "./useMenu";
import type { Tab } from "./useView";

const PLACES: [Tab, string, IconName][] = [
  ["today", "Today", "home"],
  ["todos", "To-dos", "check"],
  ["projects", "Projects", "folder"],
  ["people", "People", "people"],
  ["notes", "Notes", "note"],
  ["snow", "Snow", "snow"],
  ["review", "Review", "inbox"],
  ["ask", "Ask", "chat"],
];

/** Every place in SB. Beside the page on a wide screen, where it folds down to icons; over it on a phone. */
export function Menu({
  drawer,
  open,
  onFlip,
  tab,
  project,
  projects,
  review,
  online,
  draft,
  onGo,
  onProject,
  onSearch,
  onWrite,
  onTalk,
}: {
  drawer?: boolean;
  open: boolean;
  onFlip: () => void; // fold or unfold; on a phone, close
  tab: Tab;
  project: string | null;
  projects: Project[];
  review: number;
  online: boolean;
  draft: boolean;
  onGo: (t: Tab) => void;
  onProject: (id: string) => void;
  onSearch: () => void;
  onWrite: () => void;
  onTalk: () => void;
}) {
  const [listed, flipListed] = useOpen("sb-menu-projects");
  const inProject = tab === "projects" && projects.some((p) => p.id === project);
  const place = (id: Tab, label: string, icon: IconName, onClick = () => onGo(id)) => {
    const here = tab === id && label !== "Search" && !(id === "projects" && inProject && open && listed);
    return (
      <button className={here ? "side-item on" : "side-item"} aria-current={here ? "page" : undefined} aria-label={id === "review" && review ? `${label}, ${review} waiting` : label} title={open ? undefined : label} onClick={onClick} type="button">
        <Icon name={icon} size={21} />
        <span className="side-label">{label}</span>
        {id === "review" && review > 0 && <span className="side-badge">{review}</span>}
      </button>
    );
  };
  return (
    <nav className={`side ${open ? "" : "folded"} ${drawer ? "drawer" : ""}`} aria-label="Menu">
      <div className="side-top">
        {open && (
          <button className="brand" onClick={() => onGo("today")} type="button">
            <Mark /> SB
            {!online && <span className="offline">Offline</span>}
          </button>
        )}
        <button className="icon-btn" onClick={onFlip} aria-label={drawer ? "Close menu" : open ? "Collapse menu" : "Expand menu"} aria-expanded={open} title={drawer ? undefined : open ? "Collapse menu" : "Expand menu"} type="button">
          <Icon name={drawer ? "close" : "panel"} size={20} />
        </button>
      </div>

      {!drawer && (
        <div className="side-new">
          <button className="primary" onClick={onWrite} aria-label={draft ? "Continue draft" : "Write a note"} title={open ? undefined : draft ? "Continue draft" : "Write a note"} type="button">
            <Icon name="plus" size={20} /> <span className="side-label">{draft ? "Continue draft" : "Write a note"}</span>
          </button>
          <button onClick={onTalk} aria-label="New voice note" title="New voice note" type="button">
            <Icon name="mic" size={20} />
          </button>
        </div>
      )}

      <div className="side-list">
        {PLACES.map(([id, label, icon]) =>
          id === "projects" ? (
            <div key={id}>
              <div className="side-group">
                {place(id, label, icon)}
                {open && projects.length > 0 && (
                  <button className="side-fold" onClick={flipListed} aria-expanded={listed} aria-label={listed ? "Hide projects" : "Show projects"} type="button">
                    <Icon name="next" size={16} />
                  </button>
                )}
              </div>
              {open && listed && (
                <div className="side-projects">
                  {projects.map((p) => (
                    <button key={p.id} className={inProject && p.id === project ? "side-item on" : "side-item"} aria-current={inProject && p.id === project ? "page" : undefined} onClick={() => onProject(p.id)} type="button">
                      <span className="dot" style={{ background: p.color }} />
                      <span className="clip">{p.name}</span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div key={id}>{place(id, label, icon)}</div>
          ),
        )}
      </div>

      <div className="side-list side-foot">
        {place("about", "About me", "person")}
        {!drawer && (
          <>
            {place("notes", "Search", "search", onSearch)}
            {place("settings", "Settings", "settings")}
          </>
        )}
      </div>
    </nav>
  );
}
