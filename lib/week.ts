// Times SB suggests keeping for what matters. Nothing reaches the calendar until the user saves it there.
export const SLOT_KINDS = { family: "Family", fun: "Fun", health: "Health", project: "Side project", home: "Home", rest: "Rest" } as const;
export type SlotKind = keyof typeof SLOT_KINDS;

export interface Slot {
  id: string;
  kind: SlotKind;
  title: string;
  why: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  start: number; // the same moment, for comparing
  minutes: number;
  status: "new" | "held" | "no";
  createdAt: number;
}

export const slotEnd = (s: Slot) => s.start + s.minutes * 60000;
/** Still to decide on, soonest first. */
export const openSlots = (slots: Slot[], now = Date.now()) => slots.filter((s) => s.status === "new" && s.start > now).sort((a, b) => a.start - b.start);
