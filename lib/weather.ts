// Snow and weather for skiing with small kids and riding off trail. Nothing here says a place is
// safe to ride: it only compares conditions, and the Snow page links to the avalanche forecast.

export interface Day {
  date: string; // YYYY-MM-DD where the places are
  hi: number | null; // °F
  lo: number | null;
  feels: number | null; // the best it feels between 10am and 3pm
  gust: number | null; // mph, strongest between 8am and 5pm
  snow: number | null; // inches; null when it isn't forecast yet
}
export interface Place {
  id: string;
  name: string;
  kind: "home" | "ski" | "ride";
  days: Day[]; // empty when the forecast couldn't be read
  later: number | null; // inches in the 5 days after the first 5, from another forecast
  station?: string;
  depth: number | null; // inches on the ground now
  depthNew: number | null; // change in 24 hours
  alerts: string[];
}
export interface Weather {
  at: number;
  places: Place[];
}

export const ZONE = "America/Denver";
export const denver = (now = new Date()) => ({
  day: now.toLocaleDateString("en-CA", { timeZone: ZONE }),
  hour: Number(now.toLocaleString("en-US", { timeZone: ZONE, hour: "2-digit", hourCycle: "h23" })),
});
const weekday = (d: string) => new Date(`${d}T12:00:00Z`).getUTCDay();
export const dayName = (d: string, today: string) => (d === today ? "Today" : new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short" }));

/** Weekends, the winter school holidays and the Monday holidays in January and February. */
export function dayOff(d: string): boolean {
  const w = weekday(d);
  const md = d.slice(5);
  if (w === 0 || w === 6 || md >= "12-21" || md <= "01-03") return true;
  return w === 1 && (md.startsWith("01") || md.startsWith("02")) && Number(d.slice(8)) >= 15 && Number(d.slice(8)) <= 21;
}

/** Days still worth planning: today drops out once the afternoon is under way. */
export const ahead = (days: Day[], now = new Date()) => {
  const { day, hour } = denver(now);
  return days.filter((d) => d.date > day || (d.date === day && hour < 14));
};

export interface Verdict {
  level: "good" | "ok" | "no";
  label: string;
}
/** Is it a day for small kids on the hill? Cold and wind matter more than new snow. */
export function kidDay(d: Day): Verdict | null {
  if (d.feels === null || d.gust === null) return null;
  if (d.feels <= 10) return { level: "no", label: "Too cold" };
  if (d.gust >= 35) return { level: "no", label: "Too windy" };
  if (d.feels < 18) return { level: "ok", label: "Chilly" };
  if (d.gust >= 25) return { level: "ok", label: "Breezy" };
  return { level: "good", label: "Good" };
}

export interface SkiPick {
  day: Day;
  score: number;
}
/** The best weekend day for a family ski day, and a weekday off if one is clearly better. */
export function skiPicks(ski: Place | undefined, now = new Date()): SkiPick[] {
  const weekend = (d: Day) => [0, 6].includes(weekday(d.date));
  const a = bestOf(ski, weekend, now);
  const b = bestOf(ski, (d) => dayOff(d.date) && !weekend(d), now);
  if (!a || !b) return [a ?? b].filter((x) => x !== null);
  return b.score > a.score + 10 ? [a, b] : [a];
}
function bestOf(ski: Place | undefined, fits: (d: Day) => boolean, now: Date): SkiPick | null {
  const score = (d: Day, v: Verdict) => (v.level === "good" ? 100 : 0) + Math.min(d.feels!, 32) - d.gust! / 2 + Math.min(d.snow ?? 0, 6);
  let best: SkiPick | null = null;
  for (const day of ahead(ski?.days ?? [], now)) {
    const verdict = kidDay(day);
    if (!verdict || verdict.level === "no" || !fits(day)) continue;
    const s = score(day, verdict);
    if (!best || s > best.score) best = { day, score: s };
  }
  return best;
}

export const THIN = 30; // inches at the station: rocks and logs off trail are often barely covered below this

/** New snow up to and including that day, counting the day before. */
export function fresh(p: Place, date: string): number {
  const i = p.days.findIndex((d) => d.date === date);
  return (p.days[i - 1]?.snow ?? 0) + (p.days[i]?.snow ?? 0);
}

/** Where and when off-trail riding looks best on the days off: new snow and depth, less wind and cold. */
export function bestRide(places: Place[], now = new Date()): { place: Place; day: Day; fresh: number } | null {
  let best: { place: Place; day: Day; fresh: number; score: number } | null = null;
  for (const place of places) {
    if (place.kind !== "ride" || place.depth === null) continue;
    for (const day of ahead(place.days, now)) {
      if (!dayOff(day.date) || day.snow === null) continue;
      const f = fresh(place, day.date);
      const s = f * 1.5 + Math.min(place.depth, 60) / 5 - Math.max(0, (day.gust ?? 0) - 25) / 5 - Math.max(0, 10 - (day.hi ?? 10)) / 5 - (place.depth < THIN ? 5 : 0);
      if (!best || s > best.score) best = { place, day, fresh: f, score: s };
    }
  }
  return best;
}

export const inches = (n: number | null) => (n === null ? "–" : n <= 0 ? '0"' : n < 0.5 ? '<1"' : `${Math.round(n)}"`);
export const deg = (n: number | null) => (n === null ? "–" : `${Math.round(n)}°`);
export const total = (days: Day[]) => {
  const known = days.filter((d) => d.snow !== null);
  return known.length ? known.reduce((a, d) => a + d.snow!, 0) : null;
};

/** The place with the most snow on the way in the next 3 days, if it's enough to plan around. */
export function storm(w: Weather, now = new Date()): { place: Place; snow: number } | null {
  let best: { place: Place; snow: number } | null = null;
  for (const place of w.places) {
    const snow = place.kind === "home" ? null : total(ahead(place.days, now).slice(0, 3));
    if (snow !== null && snow >= 2 && snow > (best?.snow ?? 0)) best = { place, snow };
  }
  return best;
}

/** The one line for Today and the 7am brief. In the evening it looks at tomorrow. */
export function weatherLine(w: Weather, now = new Date()): { when: string; text: string } | null {
  const { day, hour } = denver(now);
  const late = hour >= 16;
  const ski = w.places.find((p) => p.kind === "ski");
  const d = ski?.days.find((x) => (late ? x.date > day : x.date === day));
  const parts: string[] = [];
  if (d && (d.hi !== null || d.gust !== null)) {
    const v = dayOff(d.date) ? kidDay(d) : null;
    parts.push(`Ski area ${[deg(d.hi), d.gust !== null && `gusts ${Math.round(d.gust)}`, (d.snow ?? 0) >= 0.5 && `${inches(d.snow)} new`].filter(Boolean).join(", ")}${v?.level === "no" ? `, ${v.label.toLowerCase()} for kids` : ""}`);
  }
  const deep = w.places.filter((p) => p.kind === "ride" && p.depth !== null).sort((a, b) => b.depth! - a.depth!)[0];
  if (deep) parts.push(`${deep.name} ${inches(deep.depth)}${deep.depthNew && deep.depthNew > 0 ? `, +${Math.round(deep.depthNew)}"` : ""}`);
  return parts.length ? { when: late ? "Tomorrow" : "Today", text: parts.join(". ") } : null;
}

/** For the AI's answers. Leaves out where home is. */
export function weatherContext(w: Weather, now = new Date()): string {
  const { day } = denver(now);
  const row = (d: Day) => `${d.date} (${dayName(d.date, day)}): high ${deg(d.hi)}F, low ${deg(d.lo)}F, feels ${deg(d.feels)}F midday, daytime gusts ${d.gust === null ? "?" : Math.round(d.gust)} mph, new snow ${d.snow === null ? "not forecast yet" : inches(d.snow)}`;
  return [
    `WEATHER AND SNOW around Steamboat Springs (National Weather Service and SNOTEL stations, read ${new Date(w.at).toLocaleString("en-US", { timeZone: ZONE })}). He skis with small kids, who need it warmer and calmer, and rides snowmobiles off trail. Never call riding or a slope safe; mention checking the avalanche forecast when suggesting a ride.`,
    ...w.places.map((p) => `${p.name}${p.depth !== null ? `, ${inches(p.depth)} on the ground${p.depthNew !== null ? ` (${p.depthNew >= 0 ? "+" : ""}${p.depthNew}" in 24 hours)` : ""}` : ""}${p.alerts.length ? `, alerts: ${p.alerts.join("; ")}` : ""}\n${p.days.map(row).join("\n") || "no forecast"}`),
  ].join("\n");
}
