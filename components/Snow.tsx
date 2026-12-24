"use client";
import { useState } from "react";
import { ahead, bestRide, dayName, dayOff, deg, denver, inches, kidDay, skiPicks, THIN, total, ZONE, type Weather } from "@/lib/weather";
import { Icon } from "./icons";

const LINKS: [string, string][] = [
  ["Lifts and trails", "https://www.steamboat.com/the-mountain/mountain-report"],
  ["Avalanche forecast", "https://avalanche.state.co.us/forecasts"],
  ["OpenSnow", "https://opensnow.com/location/steamboat"],
  ["Trail grooming", "https://routtpowderriders.com"],
];

export function Snow({ weather, onBack }: { weather: Weather | null; onBack: () => void }) {
  const [pick, setPick] = useState("ski");
  const back = (
    <button className="link" onClick={onBack} type="button">
      <Icon name="back" size={20} /> Back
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
  const place = places.find((p) => p.id === pick) ?? places[0];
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

      <section>
        <h2>Family ski day</h2>
        <p className="snow-pick">
          {first ? (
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
              <div key={d.date} className={`${v?.level ?? ""} ${dayOff(d.date) ? "" : "workday"}`}>
                <b>{dayName(d.date, today)}</b>
                <i />
                <span>{v?.label ?? "–"}</span>
              </div>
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
              has the best mix of depth and new snow: {inches(ride.place.depth)} on the ground, {inches(ride.fresh)} new, gusts {ride.day.gust === null ? "unknown" : `${Math.round(ride.day.gust)} mph`}.
              {ride.place.depth! < THIN && " Cover is thin off trail."}
            </>
          ) : (
            "Not enough snow data to compare right now."
          )}
        </p>
        {rides.length > 0 && (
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
                  <td>{p.depthNew === null ? "–" : p.depthNew > 0 ? `+${Math.round(p.depthNew)}"` : `${Math.round(p.depthNew)}"`}</td>
                  <td>{inches(total(ahead(p.days, now).slice(0, 3)))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2>Forecast</h2>
        <div className="chips">
          {places.map((p) => (
            <button key={p.id} className="pill" aria-pressed={p.id === place.id} onClick={() => setPick(p.id)} type="button">
              {p.name}
            </button>
          ))}
        </div>
        {place.days.length ? (
          <table>
            <thead>
              <tr>
                <th>Day</th>
                <th>Snow</th>
                <th>High / low</th>
                <th>Gusts</th>
              </tr>
            </thead>
            <tbody>
              {place.days.filter((d) => d.date > today || hour < 18).map((d) => (
                <tr key={d.date}>
                  <td>{dayName(d.date, today)}</td>
                  <td>{(d.snow ?? 0) >= 0.5 ? <b>{inches(d.snow)}</b> : inches(d.snow)}</td>
                  <td>
                    {deg(d.hi)} <span className="muted">/ {deg(d.lo)}</span>
                  </td>
                  <td>{d.gust === null ? "–" : Math.round(d.gust)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">No forecast for here right now.</p>
        )}
        {place.later !== null && (
          <p className="small muted">
            Days 6 to 10: about {inches(place.later)} of snow (Open-Meteo, a rough guess).
          </p>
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
