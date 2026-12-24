"use client";
import type { Area, Item, Project } from "@/lib/types";
import { Icon, Mark, type IconName } from "./icons";
import { useOpen } from "./useMenu";
import type { Tab } from "./useView";
import { Progress } from "./ui";

const PLACES: ([Tab, string, IconName] | null)[] = [
  ["today", "Today", "star"],
  ["pages", "My pages", "bookmark"],
  ["upcoming", "Upcoming", "calendar"],
  ["todos", "To-dos", "check"],
  ["someday", "Someday", "box"],
  null,
  ["review", "Review", "inbox"],
  ["ask", "Ask", "chat"],
  ["notes", "Notes", "note"],
  ["people", "People", "people"],
  ["snow", "Snow", "snow"],
];

/** Every place in SB. Beside the page on a wide screen, where it folds down to icons; over it on a phone. */
export function Menu({
  drawer,
  open,
  onFlip,
  tab,
  project,
  projects,
  items,
  review,
  pages,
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
  items: Item[];
  review: number;
  pages: { count: number; urgent: number };
  online: boolean;
  draft: boolean;
  onGo: (t: Tab) => void;
  onProject: (id: string) => void;
  onSearch: () => void;
  onWrite: () => void;
  onTalk: () => void;
}) {
  const inProject = tab === "projects" && projects.some((p) => p.id === project);
  const place = (id: Tab, label: string, icon: IconName, onClick = () => onGo(id)) => {
    const badge = id === "review" ? review : id === "pages" ? pages.urgent : 0;
    const here = (tab === id || (id === "today" && tab === "focus")) && label !== "Search";
    return (
      <button className={here ? "side-item on" : "side-item"} aria-current={here ? "page" : undefined} aria-label={badge ? `${label}, ${badge} ${id === "pages" ? "urgent" : "waiting"}` : label} title={open ? undefined : label} onClick={onClick} type="button">
        <Icon name={icon} size={21} />
        <span className="side-label">{label}</span>
        {badge > 0 && <span className="side-badge">{badge}</span>}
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
        {PLACES.filter((x) => x?.[0] !== "pages" || pages.count > 0).map((x, n) => (x ? <div key={x[0]}>{place(...x)}</div> : <hr key={n} />))}
        {open ? (
          <>
            {(["work", "personal"] as const).map((a) => (
              <Group key={a} area={a} projects={projects.filter((p) => p.area === a)} items={items} current={inProject ? project : null} onProject={onProject} />
            ))}
            <button className={tab === "projects" && !inProject ? "side-item side-all on" : "side-item side-all"} aria-current={tab === "projects" && !inProject ? "page" : undefined} onClick={() => onGo("projects")} type="button">
              All projects
            </button>
          </>
        ) : (
          place("projects", "Projects", "folder")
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

/** One half of life in the menu, with its busiest projects. Folds away. */
function Group({ area, projects, items, current, onProject }: { area: Area; projects: Project[]; items: Item[]; current: string | null; onProject: (id: string) => void }) {
  const [listed, flip] = useOpen(`sb-menu-${area}`);
  const name = area === "work" ? "Work" : "Personal";
  if (!projects.length) return null;
  return (
    <div className="side-group">
      <button className="side-fold" onClick={flip} aria-expanded={listed} aria-label={`${listed ? "Hide" : "Show"} ${name} projects`} type="button">
        <span>{name}</span>
        <Icon name="next" size={15} />
      </button>
      {listed && (
        <div className="side-projects">
          {projects.map((p) => (
            <button key={p.id} className={p.id === current ? "side-item on" : "side-item"} aria-current={p.id === current ? "page" : undefined} onClick={() => onProject(p.id)} type="button">
              <Progress p={p} items={items} />
              <span className="clip">{p.name}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
