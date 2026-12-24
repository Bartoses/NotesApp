import { unstable_cache } from "next/cache";
import { denver, ZONE, type Day, type Place, type Weather } from "./weather";

// Forecasts and alerts: National Weather Service. Snow on the ground: USDA SNOTEL stations.
// Snow further out: Open-Meteo (free for personal use, so it may be missing on a busy day).
const MOCK = process.env.SB_WEATHER_MOCK;
const NWS = MOCK ? `${MOCK}/nws` : "https://api.weather.gov";
const SNOTEL = MOCK ? `${MOCK}/snotel` : "https://wcc.sc.egov.usda.gov";
const METEO = MOCK ? `${MOCK}/meteo` : "https://api.open-meteo.com";

interface Spot {
  id: string;
  name: string;
  kind: Place["kind"];
  at: [number, number];
  station?: [string, string];
}
/** Roughly where home is, set on the server so it never appears in the code. Falls back to downtown. */
function home(): [number, number] {
  const [lat, lon] = (process.env.WEATHER_HOME ?? "").split(",").map(Number);
  return lat > 24 && lat < 50 && lon > -125 && lon < -66 ? [Number(lat.toFixed(2)), Number(lon.toFixed(2))] : [40.485, -106.832];
}
const spots = (): Spot[] => [
  { id: "home", name: "Home", kind: "home", at: home() },
  { id: "ski", name: "Ski area", kind: "ski", at: [40.457, -106.76] },
  { id: "buff", name: "Buff Pass", kind: "ride", at: [40.537, -106.677], station: ["825:CO:SNTL", "Tower"] },
  { id: "ears", name: "Rabbit Ears", kind: "ride", at: [40.39, -106.65], station: ["709:CO:SNTL", "Rabbit Ears"] },
  { id: "hahns", name: "Hahns Peak & Columbine", kind: "ride", at: [40.85, -106.95], station: ["467:CO:SNTL", "Elk River"] },
  { id: "lake", name: "Steamboat Lake", kind: "ride", at: [40.8, -106.95] },
];

async function get<T>(url: string, revalidate?: number): Promise<T> {
  const res = await fetch(url, {
    headers: { "user-agent": "sb-notes-app", accept: "application/json" },
    signal: AbortSignal.timeout(9000),
    ...(revalidate && !MOCK ? { next: { revalidate } } : { cache: "no-store" as const }),
  });
  if (!res.ok) throw new Error(`${new URL(url).hostname} answered ${res.status}`);
  return (await res.json()) as T;
}
const twice = <T>(f: () => Promise<T>) => f().catch(f); // the weather service often fails once and then works

interface Series {
  values?: { validTime: string; value: number | null }[];
}
type Grid = Record<"temperature" | "maxTemperature" | "windChill" | "windGust" | "snowfallAmount", Series | undefined>;

const localDay = new Intl.DateTimeFormat("en-CA", { timeZone: ZONE });
const localHour = new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hour: "2-digit", hourCycle: "h23" });
const HOUR = 3600000;

/** One value per hour. Amounts (snow) are spread evenly over their period. */
function hourly(s: Series | undefined, amount = false): Map<number, number> {
  const out = new Map<number, number>();
  for (const v of s?.values ?? []) {
    const m = /^(.+)\/P(?:(\d+)D)?(?:T(?:(\d+)H)?)?/.exec(v.validTime);
    const start = m ? Date.parse(m[1]) : NaN;
    if (!m || Number.isNaN(start) || typeof v.value !== "number") continue;
    const hours = Math.min(240, Number(m[2] ?? 0) * 24 + Number(m[3] ?? 0)) || 1;
    for (let h = 0; h < hours; h++) out.set(start + h * HOUR, amount ? v.value / hours : v.value);
  }
  return out;
}

export function toDays(g: Grid, now = new Date()): Day[] {
  const temp = hourly(g.temperature);
  const chill = hourly(g.windChill);
  const gust = hourly(g.windGust);
  const snow = hourly(g.snowfallAmount, true);
  const f = (c: number) => c * 1.8 + 32;
  const today = denver(now).day;
  const days = new Map<string, Day & { hours: number; snowHours: number }>();
  for (const t of [...new Set([...temp.keys(), ...snow.keys()])].sort((a, b) => a - b)) {
    const date = localDay.format(t);
    if (date < today) continue;
    const d = days.get(date) ?? { date, hi: null, lo: null, feels: null, gust: null, snow: null, hours: 0, snowHours: 0 };
    days.set(date, d);
    const h = Number(localHour.format(t));
    const c = temp.get(t);
    if (c !== undefined) {
      d.hours++;
      d.hi = Math.max(d.hi ?? -99, f(c));
      d.lo = Math.min(d.lo ?? 199, f(c));
      if (h >= 10 && h < 15) d.feels = Math.max(d.feels ?? -99, f(Math.min(c, chill.get(t) ?? c)));
    }
    const w = gust.get(t);
    if (w !== undefined && h >= 8 && h < 17) d.gust = Math.max(d.gust ?? 0, w / 1.609);
    const s = snow.get(t);
    if (s !== undefined) {
      d.snowHours++;
      d.snow = (d.snow ?? 0) + s / 25.4;
    }
  }
  // The hours already gone aren't in the forecast, but today's high still is.
  const high = g.maxTemperature?.values?.[0];
  const now0 = days.get(today);
  if (now0 && now0.hi !== null && typeof high?.value === "number" && localDay.format(Date.parse(high.validTime.split("/")[0])) === today) now0.hi = Math.max(now0.hi, f(high.value));
  // Leave out a last day that is only partly forecast, and snow for days it only partly covers.
  return [...days.values()]
    .filter((d) => d.date === today || d.hours >= 20)
    .slice(0, 7)
    .map(({ hours: _h, snowHours, ...d }) => ({ ...d, snow: d.date === today || snowHours >= 20 ? d.snow : null }));
}

async function forecast([lat, lon]: [number, number]): Promise<Day[]> {
  const p = await twice(() => get<{ properties: { forecastGridData: string } }>(`${NWS}/points/${lat},${lon}`, 86400));
  const url = p.properties.forecastGridData;
  if (!url.startsWith(`${NWS}/`)) throw new Error("unexpected forecast address");
  return toDays((await twice(() => get<{ properties: Grid }>(url))).properties);
}

async function alerts([lat, lon]: [number, number]): Promise<string[]> {
  const a = await get<{ features?: { properties?: { event?: unknown } }[] }>(`${NWS}/alerts/active?point=${lat},${lon}`);
  return [...new Set((a.features ?? []).map((x) => x.properties?.event).filter((e): e is string => typeof e === "string" && e.length < 60))].slice(0, 3);
}

interface Reading {
  stationTriplet: string;
  data?: { values?: { date: string; value: number | null }[] }[];
}
export function readDepth(values: { date: string; value: number | null }[], now = Date.now()): { depth: number | null; depthNew: number | null } {
  // Station clocks run on Mountain Standard Time all year.
  const good = values
    .map((v) => ({ t: Date.parse(`${v.date.replace(" ", "T")}:00-07:00`), v: v.value }))
    .filter((x): x is { t: number; v: number } => typeof x.v === "number" && x.v >= 0 && x.v < 300 && !Number.isNaN(x.t));
  const last = good.at(-1);
  if (!last || now - last.t > 18 * HOUR) return { depth: null, depthNew: null };
  const before = good.filter((x) => Math.abs(last.t - x.t - 24 * HOUR) <= 2 * HOUR).at(-1);
  return { depth: last.v, depthNew: before ? last.v - before.v : null };
}
async function depths(ids: string[]) {
  const q = `stationTriplets=${ids.join(",")}&elements=SNWD&duration=HOURLY&beginDate=-48&endDate=0`;
  const list = await twice(() => get<Reading[]>(`${SNOTEL}/awdbRestApi/services/v1/data?${q}`));
  return new Map(list.map((s) => [s.stationTriplet, readDepth(s.data?.[0]?.values ?? [])]));
}

/** Days 6 to 10, for spotting the next storm. */
async function laterSnow(list: Spot[]): Promise<Map<string, number>> {
  const q = `latitude=${list.map((s) => s.at[0])}&longitude=${list.map((s) => s.at[1])}&daily=snowfall_sum&precipitation_unit=inch&timezone=${ZONE}&forecast_days=10`;
  const res = await get<{ daily?: { snowfall_sum?: (number | null)[] } }[]>(`${METEO}/v1/forecast?${q}`);
  const out = new Map<string, number>();
  list.forEach((s, i) => {
    const v = (res[i]?.daily?.snowfall_sum ?? []).slice(5, 10).filter((x): x is number => typeof x === "number");
    if (v.length === 5) out.set(s.id, v.reduce((a, b) => a + b, 0));
  });
  return out;
}

async function load(): Promise<Weather> {
  const list = spots();
  const failed = (what: string) => (e: unknown) => {
    console.error(`weather: ${what}:`, e instanceof Error ? e.message : "unknown");
    return null;
  };
  const [days, warn, snow, later] = await Promise.all([
    Promise.all(list.map((s) => forecast(s.at).catch(failed(s.id)))),
    Promise.all(list.map((s) => alerts(s.at).catch(() => null))),
    depths(list.flatMap((s) => (s.station ? [s.station[0]] : []))).catch(failed("snow stations")),
    laterSnow(list.filter((s) => s.kind !== "home")).catch(failed("further out")),
  ]);
  if (days.every((d) => !d) && !snow) throw new Error("no weather source answered");
  return {
    at: Date.now(),
    places: list.map((s, i) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      days: days[i] ?? [],
      later: later?.get(s.id) ?? null,
      station: s.station?.[1],
      ...((s.station && snow?.get(s.station[0])) || { depth: null, depthNew: null }),
      alerts: warn[i] ?? [],
    })),
  };
}

/** Shared by every device for up to half an hour, so the free services aren't asked too often. */
export const getWeather = (): Promise<Weather> => (MOCK ? load() : unstable_cache(load, ["weather-1", String(Math.floor(Date.now() / 1800000))], { revalidate: 3600 })());
