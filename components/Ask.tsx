"use client";
import { useRef, useState } from "react";
import { brainContext, passcode, todayISO } from "@/lib/brain";
import { useDictation } from "./hooks";
import { Icon } from "./icons";
import { RichText } from "./RichText";

interface Msg {
  role: "user" | "assistant";
  content: string;
}

const STARTERS = ["What should I focus on today?", "What am I waiting on from people?", "Plan my week around my calendar", "Which emails need a reply?", "What ideas have I captured lately?"];

export function Ask({ online }: { online: boolean }) {
  const [msgs, setMsgs] = useState<Msg[]>([]);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const lastQ = useRef<HTMLDivElement>(null);
  const dict = useDictation((t) => setQ((p) => (p ? p + " " : "") + t));

  async function ask(question: string) {
    if (!question.trim() || busy) return;
    if (!online) {
      setMsgs((m) => [...m, { role: "user", content: question }, { role: "assistant", content: "You're offline. Ask again when you have a connection; your notes are all still here." }]);
      return;
    }
    if (dict.listening) dict.toggle();
    const history = msgs;
    setMsgs([...history, { role: "user", content: question }, { role: "assistant", content: "" }]);
    setQ("");
    setBusy(true);
    try {
      const res = await fetch("/api/ask", {
        method: "POST",
        headers: { "content-type": "application/json", "x-sb-passcode": await passcode() },
        body: JSON.stringify({ question, today: todayISO(), context: await brainContext(), history }),
      });
      if (!res.ok || !res.body) {
        const err = await res.json().catch(() => ({ error: `HTTP ${res.status}` }));
        throw new Error(err.error);
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let acc = "";
      let follow = true; // until the question reaches the top, so a long answer is read from its start
      const stop = () => (follow = false);
      window.addEventListener("wheel", stop, { once: true, passive: true });
      window.addEventListener("touchmove", stop, { once: true, passive: true });
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        acc += dec.decode(value, { stream: true });
        setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: acc }]);
        if (follow && lastQ.current) {
          lastQ.current.scrollIntoView({ block: "start" });
          if (lastQ.current.getBoundingClientRect().top < 100) follow = false;
        }
      }
    } catch (e) {
      setMsgs((m) => [...m.slice(0, -1), { role: "assistant", content: `Couldn't answer: ${e instanceof Error ? e.message : e}` }]);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="view ask">
      {msgs.length === 0 && (
        <>
          <h1>Ask SB</h1>
          <p className="muted">SB answers from your notes, to-dos and projects.</p>
          <div className="starters">
            {STARTERS.map((s) => (
              <button key={s} onClick={() => ask(s)} type="button">
                {s}
              </button>
            ))}
          </div>
        </>
      )}
      <div className="chat">
        {msgs.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`} ref={i === msgs.length - 2 ? lastQ : undefined}>
            {m.role === "user" ? m.content : m.content ? <RichText text={m.content} /> : busy && i === msgs.length - 1 ? "Thinking…" : ""}
          </div>
        ))}
      </div>
      <form
        className="ask-bar"
        onSubmit={(e) => {
          e.preventDefault();
          ask(q);
        }}
      >
        {dict.supported && (
          <button type="button" className={`ask-mic ${dict.listening ? "on" : ""}`} onClick={dict.toggle} aria-label="Dictate question">
            <Icon name="mic" size={20} />
          </button>
        )}
        <input value={q + (dict.interim ? " " + dict.interim : "")} onChange={(e) => setQ(e.target.value)} placeholder="Ask about your notes" />
        <button className="primary" disabled={busy || !q.trim()} type="submit">
          Ask
        </button>
      </form>
    </div>
  );
}
