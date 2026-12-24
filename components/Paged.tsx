"use client";
import { useState, type ReactNode } from "react";
import { Icon } from "./icons";

/** A list that never grows: a few at a time, with arrows for the rest. */
export function Paged<T>({ list, size = 6, label, children }: { list: T[]; size?: number; label: string; children: (x: T) => ReactNode }) {
  const [page, setPage] = useState(0);
  const last = Math.max(0, Math.ceil(list.length / size) - 1);
  const at = Math.min(page, last); // the list may have shrunk
  return (
    <>
      <div className="paged">{list.slice(at * size, (at + 1) * size).map(children)}</div>
      {last > 0 && (
        <div className="pager" role="group" aria-label={`More ${label}`}>
          <button className="icon-btn" onClick={() => setPage(at - 1)} disabled={at === 0} aria-label={`Previous ${label}`} type="button">
            <Icon name="back" size={20} />
          </button>
          <span>
            {at + 1} of {last + 1}
          </span>
          <button className="icon-btn" onClick={() => setPage(at + 1)} disabled={at === last} aria-label={`Next ${label}`} type="button">
            <Icon name="next" size={20} />
          </button>
        </div>
      )}
    </>
  );
}
