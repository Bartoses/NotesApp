"use client";
import { answerUpdate, undoUpdate } from "@/lib/brain";
import { Paged } from "./Paged";
import type { Suggestion } from "@/lib/types";

const day = (d?: string | null) => (d ? new Date(`${d}T12:00`).toLocaleDateString(undefined, { weekday: "short", month: "short", day: "numeric" }) : "");

function label(s: Suggestion): string {
  const u = s.update!;
  return {
    done: "Done",
    drop: "Dropped",
    put_off: `Put off until ${day(u.date)}`,
    due: `Due ${day(u.date)}`,
    highest_priority: "Highest priority",
    high_priority: "High priority",
    normal_priority: "Medium priority",
    low_priority: "Low priority",
    same: "Already on your list",
    added: "Added",
  }[u.change];
}

/** To-dos SB changed, or wants to change, because of something you said in a note or did in Cursor. */
export function Updates({ list, reload, onMsg, onOpenNote }: { list: Suggestion[]; reload: () => void; onMsg: (m: string) => void; onOpenNote?: (id: string) => void }) {
  const run = (fn: () => Promise<string>) => async () => {
    onMsg(await fn());
    reload();
  };
  return (
    <div>
      <Paged list={list} size={3} label="updates">
        {(s) => (
        <div key={s.id} className="update">
          <div className="grow">
            <span className="update-what">{label(s)}{s.by === "cursor" && ", from Cursor"}{s.status === "pending" ? "?" : ""}</span>
            <b>{s.title}</b>
            {s.details && (
              <button className="update-quote" onClick={() => onOpenNote?.(s.noteId)} disabled={!onOpenNote} type="button">
                You said: {s.details}
              </button>
            )}
          </div>
          {s.status === "pending" ? (
            <div className="row">
              <button className="primary" onClick={run(() => answerUpdate(s.id, true))} type="button">
                Yes
              </button>
              <button onClick={run(() => answerUpdate(s.id, false))} type="button">
                No
              </button>
            </div>
          ) : (
            <button onClick={run(() => undoUpdate(s.id))} type="button">
              {s.update!.change === "same" ? "Add anyway" : "Undo"}
            </button>
          )}
        </div>
        )}
      </Paged>
    </div>
  );
}
