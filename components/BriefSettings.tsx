"use client";
import { useEffect, useState } from "react";
import { passcode } from "@/lib/brain";

type State = "loading" | "off" | "on" | "install" | "unsupported" | "blocked";

/** Turns the 7am notification on or off for this device. */
export function BriefSettings({ onMsg }: { onMsg: (m: string) => void }) {
  const [state, setState] = useState<State>("loading");
  const [busy, setBusy] = useState(false);
  const [cards, setCards] = useState<boolean | null>(null); // null hides the switch

  useEffect(() => {
    (async () => {
      const installed = matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone;
      if (!("serviceWorker" in navigator) || !("PushManager" in window)) return setState(/iPhone|iPad/.test(navigator.userAgent) && !installed ? "install" : "unsupported");
      if (Notification.permission === "denied") return setState("blocked");
      const reg = await navigator.serviceWorker.getRegistration();
      setState((await reg?.pushManager.getSubscription()) ? "on" : "off");
    })().catch(() => setState("unsupported"));
  }, []);

  async function call(method: string, body?: unknown) {
    const r = await fetch("/api/push", { method, headers: { "x-sb-passcode": await passcode(), "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({ error: `HTTP ${r.status}` }));
    if (!r.ok) throw new Error(j.error);
    return j;
  }

  async function pageCards(on?: boolean) {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (!sub) return;
    const j = await call("PATCH", { endpoint: sub.endpoint, cards: on });
    setCards(j.available ? j.cards : null);
  }
  useEffect(() => {
    if (state === "on") pageCards().catch(() => {});
    else setCards(null);
  }, [state]); // eslint-disable-line react-hooks/exhaustive-deps

  async function turnOn() {
    // Must come first: iPhones only allow the question straight after a tap.
    if ((await Notification.requestPermission()) !== "granted") return setState(Notification.permission === "denied" ? "blocked" : "off");
    const { publicKey } = await call("GET");
    const reg = await navigator.serviceWorker.ready;
    const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
    try {
      const { ok } = await call("POST", { subscription: sub.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone });
      setState("on");
      onMsg(ok ? "Morning brief is on. A preview is on its way." : "Morning brief is on, but the preview didn't send.");
    } catch (e) {
      await sub.unsubscribe();
      throw e;
    }
  }
  async function turnOff() {
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (sub) {
      await call("DELETE", { endpoint: sub.endpoint });
      await sub.unsubscribe();
    }
    setState("off");
  }
  const run = (fn: () => Promise<void>) => () => {
    setBusy(true);
    fn()
      .catch((e) => onMsg(e instanceof Error ? e.message : String(e)))
      .finally(() => setBusy(false));
  };

  return (
    <section className="card form">
      <h3>Morning brief</h3>
      <p className="muted small">A notification at 7am with your top 3 and who you&apos;re waiting on, plus your first meeting once Google is connected. It can show on your lock screen.</p>
      {state === "on" && cards !== null && (
        <label className="switch">
          <span className="grow">
            Include my most urgent page
            <span className="muted small">Personal pages can show on your lock screen.</span>
          </span>
          <input type="checkbox" role="switch" checked={cards} disabled={busy} onChange={(e) => run(pageCards.bind(null, e.target.checked))()} />
        </label>
      )}
      {state === "on" && (
        <button onClick={run(turnOff)} disabled={busy} type="button">
          Turn off on this device
        </button>
      )}
      {state === "off" && (
        <button className="primary" onClick={run(turnOn)} disabled={busy} type="button">
          Turn on at 7am
        </button>
      )}
      {state === "install" && <p className="small">On iPhone, first add SB to your Home Screen and open it from there.</p>}
      {state === "blocked" && <p className="small">Notifications are blocked for SB. Allow them in your phone or browser settings, then come back.</p>}
      {state === "unsupported" && <p className="small">This browser doesn&apos;t support notifications.</p>}
    </section>
  );
}
