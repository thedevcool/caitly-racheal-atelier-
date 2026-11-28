"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { answer, GUIDE, type GuideEntry } from "@/lib/guide";
import { Umi } from "./Umi";
import "./tour.css";

type Msg = { id: number; from: "umi" | "you"; text?: string; entry?: GuideEntry; topics?: boolean };

/**
 * Umi's guidebook, as a small chat: tap a topic or type a question, and Umi
 * answers from the guidebook in lib/guide.ts (simple matching, all local).
 * A bottom sheet on phones, a floating card on larger screens. Esc closes.
 */
export default function GuideChat({ onClose, onTour }: { onClose: () => void; onTour: () => void }) {
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      id: 0,
      from: "umi",
      text: "Hi Caitly! What would you like to do? Tap a topic, or ask me in your own words.",
    },
    { id: 1, from: "umi", topics: true },
  ]);
  const [typing, setTyping] = useState(false);
  const [q, setQ] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const n = useRef(2);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose]);

  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
  }, [msgs, typing]);

  const ask = (text: string, entry: GuideEntry | null) => {
    setMsgs((m) => [...m, { id: n.current++, from: "you", text }]);
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      setMsgs((m) => [
        ...m,
        entry
          ? { id: n.current++, from: "umi", entry }
          : {
              id: n.current++,
              from: "umi",
              text: "I don’t know that one yet. Here’s what I can help with:",
            },
        ...(entry ? [] : [{ id: n.current++, from: "umi" as const, topics: true }]),
      ]);
    }, 650);
  };

  return (
    <div className="sg" role="dialog" aria-modal="false" aria-labelledby="guide-title">
      <header className="sg-top">
        <Umi size={38} talking={typing} />
        <div>
          <h2 id="guide-title">Umi</h2>
          <p>Your atelier guide</p>
        </div>
        <button type="button" className="sg-close" aria-label="Close the guide" onClick={onClose}>
          ×
        </button>
      </header>
      <button type="button" className="sg-tour" onClick={onTour}>
        <span aria-hidden="true">▶</span> Replay the tour
      </button>
      <div className="sg-list" ref={list} aria-live="polite">
        {msgs.map((m) =>
          m.topics ? (
            <div key={m.id} className="sg-topics">
              {GUIDE.filter((g) => g.id !== "tour").map((g) => (
                <button type="button" key={g.id} onClick={() => ask(g.q, g)}>
                  {g.q}
                </button>
              ))}
            </div>
          ) : (
            <div key={m.id} className={`sg-msg from-${m.from}`}>
              {m.text && <p>{m.text}</p>}
              {m.entry && (
                <>
                  <p className="sg-q">{m.entry.q}</p>
                  <ol>
                    {m.entry.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                  {m.entry.id === "tour" ? (
                    <button type="button" className="sg-go" onClick={onTour}>
                      Replay the tour →
                    </button>
                  ) : (
                    m.entry.link && (
                      <Link className="sg-go" href={m.entry.link.href} onClick={onClose}>
                        {m.entry.link.label} →
                      </Link>
                    )
                  )}
                </>
              )}
            </div>
          ),
        )}
        {typing && (
          <div className="sg-msg from-umi sg-typing" aria-label="Umi is typing">
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
      <form
        className="sg-ask"
        onSubmit={(e) => {
          e.preventDefault();
          const text = q.trim();
          if (!text) return;
          setQ("");
          ask(text, answer(text));
        }}
      >
        <label className="sr-only" htmlFor="sg-q">
          Ask Umi
        </label>
        <input
          ref={input}
          id="sg-q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Ask me how to…"
          autoComplete="off"
        />
        <button type="submit" aria-label="Ask">
          ↑
        </button>
      </form>
    </div>
  );
}
