import type { Area } from "./types";

export type Show = "all" | Area;

/** Work on weekdays from 8 to 5, personal the rest of the time and on days off. */
export function byClock(off = false, d = new Date()): Area {
  if (off) return "personal";
  const weekday = d.getDay() > 0 && d.getDay() < 6;
  return weekday && d.getHours() >= 8 && d.getHours() < 17 ? "work" : "personal";
}
/** Names the current stretch of work or free time. A choice made by hand lasts until the next one starts. */
export const stretch = (d = new Date()) => `${d.toDateString()} ${d.getHours() < 8 ? "early" : d.getHours() < 17 ? "day" : "late"}`;
