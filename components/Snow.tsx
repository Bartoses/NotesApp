"use client";
import { useRef, useState } from "react";
import { ahead, bestRide, dayName, dayOff, deg, denver, inches, kidDay, skiPicks, storm, THIN, total, ZONE, type Weather } from "@/lib/weather";
import { Bars, glideTo } from "./Bars";
import { Icon } from "./icons";

const LINKS: [string, string][] = [
  ["Lifts and trails", "https://www.steamboat.com/the-mountain/mountain-report"],
  ["Avalanche forecast", "https://avalanche.state.co.us/forecasts"],
  ["OpenSnow", "https://opensnow.com/location/steamboat"],
  ["Trail grooming", "https://routtpowderriders.com"],
];

export function Snow({ weather, onBack }: { weather: Weather | null; onBack: () => void }) {
  const [pick, setPick] = useState<string | null>(null);
  const [day, setDay] = useState<string | null>(null); // the forecast bar tapped
  const [ski1, setSki1] = useState<string | null>(null); // the family ski day tapped
  const chart = useRef<HTMLElement>(null);
  const back = (
    <button className="link" onClick={onBack} type="button">
      <Icon name="back" size={16} /> Back
    </button>
  );
  if (!weather)
    return (
      <div className="view">
        {back}
        <p className="empty">No weather yet. It loads when you&apos;re online.</p>
      </div>
    );

  const now = new Date();
  const today = denver(now).day;
  const { places } = weather;
  const ski = places.find((p) => p.kind === "ski");
  const [first, better] = skiPicks(ski, now);
  const { hour } = denver(now);
  const ride = bestRide(places, now);
  const rides = places.filter((p) => p.kind === "ride" && p.depth !== null).sort((a, b) => b.depth! - a.depth!);
  const coming = storm(weather, now);
  const place = places.find((p) => p.id === (pick ?? coming?.place.id ?? "ski")) ?? places[0];
  const days = place.days.filter((d) => d.date > today || hour < 18);
  const next3 = total(ahead(place.days, now).slice(0, 3));
  const shown = days.find((d) => d.date === day) ?? days.reduce<(typeof days)[number] | undefined>((a, d) => (!a || (d.snow ?? 0) > (a.snow ?? 0) ? d : a), undefined);
  // One scale for every place, so switching between them compares fairly.
  const most = Math.max(4, ...places.flatMap((p) => p.days.map((d) => d.snow ?? 0)));
  const skiDay = ski?.days.find((d) => d.date === ski1);
  const mph = (n: number | null) => (n === null ? "gusts unknown" : `gusts ${Math.round(n)} mph`);
  const change = (n: number | null) => (n === null ? "–" : `${n > 0 ? "+" : ""}${Math.round(n)}"`);
  const long = (d: string) => (d === today ? "Today" : new Date(`${d}T12:00:00Z`).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "long" }));
  const warnings = new Map<string, string[]>();
  for (const p of places) for (const a of p.alerts) warnings.set(a, [...(warnings.get(a) ?? []), p.name]);
  const old = Date.now() - weather.at > 3 * 3600000;

  return (
    <div className="view snow">
      {back}
      <h1>Snow</h1>
      {old && <p className="lead">As of {new Date(weather.at).toLocaleString("en-US", { timeZone: ZONE, weekday: "short", hour: "numeric", minute: "2-digit" })}</p>}
      {[...warnings].map(([a, where]) => (
        <p key={a} className="snow-alert">
          <b>{a}</b> {where.length === places.length ? "everywhere" : where.join(", ")}
        </p>
      ))}

      <section className="card snow-hero" ref={chart}>
        <div className="hero">
          <b>{inches(next3)}</b>
          <p>
            new at {place.name}
            <span>next 3 days</span>
          </p>
        </div>
        {days.length ? (
          <>
            <Bars
              top={most}
              picked={shown?.date}
              onPick={setDay}
              bars={days.map((d) => ({
                key: d.date,
                name: dayName(d.date, today),
                note: deg(d.hi),
                label: inches(d.snow),
                says: `${long(d.date)}: ${d.snow === null ? "snow not forecast yet" : `${inches(d.snow)} new`}, high ${deg(d.hi)}`,
                parts: [{ value: d.snow ?? 0, tone: "new" }],
              }))}
            />
            {shown && (
              <p className="bar-more" aria-live="polite">
                <b>{long(shown.date)}</b> {shown.snow === null ? "snow not forecast yet" : `${inches(shown.snow)} new`}, high {deg(shown.hi)}, low {deg(shown.lo)}, {mph(shown.gust)}
              </p>
            )}
          </>
        ) : (
          <p className="muted">No forecast for here right now.</p>
        )}
        <div className="chips">
          {places.map((p) => (
            <button key={p.id} className="pill" aria-pressed={p.id === place.id} onClick={() => setPick(p.id)} type="button">
              {p.name}
            </button>
          ))}
        </div>
        {place.later !== null && <p className="small muted">Days 6 to 10: about {inches(place.later)} more (Open-Meteo, a rough guess).</p>}
      </section>

      <section>
        <h2>Family ski day</h2>
        <p className="snow-pick" aria-live="polite">
          {skiDay ? (
            <>
              <b>{long(skiDay.date)}</b> feels like {deg(skiDay.feels)}, {mph(skiDay.gust)}
              {(skiDay.snow ?? 0) >= 0.5 && `, ${inches(skiDay.snow)} new`}.
            </>
          ) : first ? (
            <>
              <b>{long(first.day.date)}</b> looks best{better && " this weekend"}: feels like {deg(first.day.feels)}, gusts {Math.round(first.day.gust!)} mph
              {(first.day.snow ?? 0) >= 0.5 && `, ${inches(first.day.snow)} new`}.
              {better && (
                <>
                  {" "}
                  <b>{long(better.day.date)}</b> is even better: {deg(better.day.feels)}, gusts {Math.round(better.day.gust!)}.
                </>
              )}
            </>
          ) : ski?.days.length ? (
            "No day off this week looks warm and calm enough for the kids."
          ) : (
            "The ski area forecast isn't available right now."
          )}
        </p>
        <div className="snow-week">
          {ahead(ski?.days ?? [], now).map((d) => {
            const v = kidDay(d);
            return (
              <button key={d.date} className={`${v?.level ?? ""} ${dayOff(d.date) ? "" : "workday"}`} aria-pressed={d.date === (ski1 ?? first?.day.date)} onClick={() => setSki1(d.date)} type="button">
                <b>{dayName(d.date, today)}</b>
                <i />
                <span>{v?.label ?? "–"}</span>
              </button>
            );
          })}
        </div>
      </section>

      <section>
        <h2>Riding</h2>
        <p className="snow-pick">
          {ride ? (
            <>
              <b>
                {ride.place.name}, {long(ride.day.date)}
              </b>{" "}
              has the best mix of depth and new snow, {mph(ride.day.gust)}.
              {ride.place.depth! < THIN && " Cover is thin off trail."}
            </>
          ) : (
            "Not enough snow data to compare right now."
          )}
        </p>
        {rides.length > 0 && (
          <>
            <p className="legend">
              <i className="base" /> On the ground <i className="new" /> New in 24 hours
            </p>
            <Bars
              tall
              top={Math.max(...rides.map((p) => p.depth!))}
              onPick={(id) => {
                setPick(id);
                setDay(null);
                glideTo(chart.current, "center");
              }}
              bars={rides.map((p) => {
                const fell = Math.min(p.depth!, Math.max(0, p.depthNew ?? 0));
                return {
                  key: p.id,
                  name: p.name,
                  note: p.depth! < THIN ? "thin" : undefined,
                  label: inches(p.depth),
                  says: `${p.name}: ${inches(p.depth)} on the ground${p.depthNew === null ? "" : `, ${change(p.depthNew)} in 24 hours`}. See its forecast.`,
                  parts: [
                    { value: p.depth! - fell, tone: "base" },
                    { value: fell, tone: "new" },
                  ],
                };
              })}
            />
            <details>
              <summary>Show the numbers</summary>
              <table>
                <thead>
                  <tr>
                    <th>On the ground</th>
                    <th>Depth</th>
                    <th>24 h</th>
                    <th>Next 3 days</th>
                  </tr>
                </thead>
                <tbody>
                  {rides.map((p) => (
                    <tr key={p.id}>
                      <td>
                        {p.name}
                        {p.depth! < THIN && <span className="muted small"> thin</span>}
                      </td>
                      <td>
                        <b>{inches(p.depth)}</b>
                      </td>
                      <td>{change(p.depthNew)}</td>
                      <td>{inches(total(ahead(p.days, now).slice(0, 3)))}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </>
        )}
      </section>

      <div className="chips">
        {LINKS.map(([label, url]) => (
          <a key={url} className="pill" href={url} target="_blank" rel="noopener noreferrer">
            {label}
          </a>
        ))}
      </div>
      <p className="small muted">Forecast: National Weather Service. Depth: SNOTEL stations. This compares conditions, not avalanche danger.</p>
    </div>
  );
}
