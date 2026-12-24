"use client";
import { useEffect, useRef, useState } from "react";
import { guessed, known, QUESTIONS, type About as Fact } from "@/lib/about";
import { answerGuess, saveAbout } from "@/lib/brain";
import { db, uid } from "@/lib/db";
import { useDictation } from "./hooks";
import { Icon } from "./icons";

/** What SB noticed by itself. Nothing counts until it's approved. */
export function Noticed({ about, reload }: { about: Fact[]; reload: () => void }) {
  const list = about.filter(guessed);
  if (!list.length) return null;
  return (
    <section>
      <h2>Is this right about you?</h2>
      {list.map((a) => (
        <div key={a.id} className="update">
          <div className="grow">
            <b>{a.text}</b>
            {a.because && <span className="muted small">{a.because}</span>}
          </div>
          <button onClick={() => answerGuess(a, true).then(reload)} type="button">
            Yes
          </button>
          <button onClick={() => answerGuess(a, false).then(reload)} type="button">
            No
          </button>
        </div>
      ))}
    </section>
  );
}

/** One answer at a time, typed or spoken. Leaving keeps what's there. */
function Editor({ label, ask, hint, text, step, onKeep, onDone, onSkip }: { label: string; ask: string; hint: string; text: string; step?: [number, number]; onKeep: (t: string) => Promise<void>; onDone: () => void; onSkip?: () => void }) {
  const [value, setValue] = useState(text);
  const dict = useDictation((t) => setValue((v) => (v && !/\s$/.test(v) ? `${v} ${t}` : v + t)));
  const live = value + (dict.interim ? ` ${dict.interim}` : "");
  const latest = useRef({ live, onKeep, saved: text });
  latest.current = { ...latest.current, live, onKeep };
  useEffect(
    () => () => {
      const l = latest.current;
      if (l.live.trim() !== l.saved.trim() && l.live.trim()) void l.onKeep(l.live);
    },
    [],
  );
  const save = async () => {
    if (dict.listening) dict.cancel();
    latest.current.saved = live;
    await onKeep(live);
    onDone();
  };
  return (
    <div className="about-edit">
      {step && (
        <>
          <div className="sort-bar" role="progressbar" aria-label="Questions" aria-valuemin={0} aria-valuemax={step[1]} aria-valuenow={step[0]}>
            <i style={{ width: `${(step[0] / step[1]) * 100}%` }} />
          </div>
          <p className="muted small">
            {step[0] + 1} of {step[1]}
          </p>
        </>
      )}
      <h1>{ask}</h1>
      <p className="muted">{hint}</p>
      <textarea rows={6} value={live} readOnly={Boolean(dict.interim)} onChange={(e) => setValue(e.target.value)} placeholder={dict.listening ? "Listening…" : "Type, or tap the mic and talk"} aria-label={label} />
      {dict.problem && <p className="small danger">{dict.problem}</p>}
      <div className="about-row">
        {dict.supported && (
          <button className={`about-mic ${dict.listening ? "on" : ""}`} onClick={dict.toggle} type="button">
            <Icon name={dict.listening ? "stop" : "mic"} size={22} /> {dict.listening ? "Stop" : "Talk"}
          </button>
        )}
        {onSkip && (
          <button onClick={onSkip} type="button">
            Skip
          </button>
        )}
        <button className="primary grow" onClick={save} disabled={!live.trim() && !text} type="button">
          {step ? (step[0] + 1 === step[1] ? "Finish" : "Next") : "Save"}
        </button>
      </div>
    </div>
  );
}

export function About({ about, reload, onBack, onLook }: { about: Fact[]; reload: () => void; onBack: () => void; onLook: () => Promise<void> }) {
  const [asking, setAsking] = useState<string[] | null>(null); // the questions of this round, fixed at the start
  const [at, setAt] = useState(0);
  const [edit, setEdit] = useState<string | null>(null);
  const [looking, setLooking] = useState(false);
  const facts = new Map(about.filter(known).map((a) => [a.id, a]));
  const open = QUESTIONS.filter((q) => !facts.has(q.id));
  const others = [...facts.values()].filter((a) => !QUESTIONS.some((q) => q.id === a.id)).sort((a, b) => a.updatedAt - b.updatedAt);
  const muted = about.filter((a) => a.id.startsWith("mute:"));

  const look = () => {
    setLooking(true);
    onLook().finally(() => setLooking(false));
  };
  const next = () => {
    if (!asking) return;
    if (at + 1 < asking.length) return setAt(at + 1);
    setAsking(null);
    look();
  };
  const back = (
    <button className="link" onClick={() => (asking ? setAsking(null) : edit ? setEdit(null) : onBack())} type="button">
      <Icon name="back" size={20} /> {asking || edit ? "About me" : "Back"}
    </button>
  );

  const q = QUESTIONS.find((x) => x.id === (asking ? asking[at] : edit));
  if (asking && q)
    return (
      <div className="view">
        {back}
        <Editor key={q.id} {...q} text="" step={[at, asking.length]} onSkip={next} onKeep={(t) => saveAbout(q.id, t).then(reload)} onDone={next} />
      </div>
    );
  if (edit)
    return (
      <div className="view">
        {back}
        <Editor key={edit} label={q?.label ?? "About me"} ask={q?.ask ?? "What else should SB know?"} hint={q?.hint ?? "Anything that helps it understand you."} text={facts.get(edit)?.text ?? ""} onKeep={(t) => saveAbout(edit, t).then(reload)} onDone={() => setEdit(null)} />
      </div>
    );

  return (
    <div className="view about">
      {back}
      <h1>About me</h1>
      <p className="muted">SB uses this to work out what matters to you. It&apos;s stored encrypted, goes to Claude when SB needs it, and is never shared with Cursor.</p>
      {open.length > 0 && (
        <button className="primary big" onClick={() => (setAt(0), setAsking(open.map((x) => x.id)))} type="button">
          {facts.size ? `Answer ${open.length} more` : `Answer ${open.length} short questions`}
        </button>
      )}
      <Noticed about={about} reload={reload} />
      {facts.size > 0 && (
        <section className="about-list">
          {[...QUESTIONS.filter((x) => facts.has(x.id)).map((x) => [x.id, x.label] as const), ...others.map((a) => [a.id, "Also"] as const)].map(([id, label]) => (
            <button key={id} onClick={() => setEdit(id)} type="button">
              <span className="muted small">{label}</span>
              <span className="about-text">{facts.get(id)!.text}</span>
            </button>
          ))}
        </section>
      )}
      <div className="row wrap about-more">
        <button onClick={() => setEdit(uid())} type="button">
          Add something else
        </button>
        {facts.size > 0 && (
          <button onClick={look} disabled={looking} type="button">
            {looking ? "Looking…" : "Look for heads-ups now"}
          </button>
        )}
      </div>
      {muted.length > 0 && (
        <section>
          <h2>Not shown in Heads up</h2>
          {muted.map((m) => (
            <div key={m.id} className="update">
              <span className="grow">{m.text}</span>
              <button onClick={async () => (await (await db()).delete("about", m.id), reload())} type="button">
                Show again
              </button>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}
