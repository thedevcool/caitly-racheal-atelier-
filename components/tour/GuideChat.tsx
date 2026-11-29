"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { answer, CATS, GUIDE, type GuideCat, type GuideEntry } from "@/lib/guide";
import { Umi } from "./Umi";
import "./tour.css";

/** topics: "all" shows the groups; a group id shows that group's questions */
type Msg = { id: number; from: "umi" | "you"; text?: string; entry?: GuideEntry; topics?: "all" | GuideCat };

/**
 * Umi's guidebook, as a small chat: pick a group and a question, or type
 * one, and Umi answers from the guidebook in lib/guide.ts (simple matching,
 * all local). Each answer offers "Show me how" (Umi walks her through it on
 * the real screen) and "Take me there". A bottom sheet on phones, a floating
 * card on larger screens. Esc closes.
 */
export default function GuideChat({
  onClose,
  onTour,
}: {
  onClose: () => void;
  /** start the full tour, or a guidebook entry's walkthrough */
  onTour: (guideId?: string) => void;
}) {
  const [msgs, setMsgs] = useState<Msg[]>([
    {
      id: 0,
      from: "umi",
      text: "Hi Caitly! What would you like to do? Pick a topic, or ask me in your own words.",
    },
    { id: 1, from: "umi", topics: "all" },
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

  const say = (you: string, ...umi: Omit<Msg, "id" | "from">[]) => {
    setMsgs((m) => [...m, { id: n.current++, from: "you", text: you }]);
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      setMsgs((m) => [...m, ...umi.map((u) => ({ id: n.current++, from: "umi" as const, ...u }))]);
    }, 550);
  };
  const openCat = (c: (typeof CATS)[number]) =>
    say(c.label, { text: `Here’s what I can help with in ${c.label}:` }, { topics: c.id });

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
        ...(entry ? [] : [{ id: n.current++, from: "umi" as const, topics: "all" as const }]),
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
      <button type="button" className="sg-tour" onClick={() => onTour()}>
        <span aria-hidden="true">▶</span> Replay the tour
      </button>
      <div className="sg-list" ref={list} aria-live="polite">
        {msgs.map((m) =>
          m.topics === "all" ? (
            <div key={m.id} className="sg-topics is-cats">
              {CATS.map((c) => (
                <button type="button" key={c.id} onClick={() => openCat(c)}>
                  {c.label}
                </button>
              ))}
            </div>
          ) : m.topics ? (
            <div key={m.id} className="sg-topics">
              {GUIDE.filter((g) => g.cat === m.topics && g.id !== "tour").map((g) => (
                <button type="button" key={g.id} onClick={() => ask(g.q, g)}>
                  {g.q}
                </button>
              ))}
              <button
                type="button"
                className="sg-all"
                onClick={() => say("All topics", { text: "Here’s everything:" }, { topics: "all" })}
              >
                ‹ All topics
              </button>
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
                  <div className="sg-acts">
                    {m.entry.id === "tour" && (
                      <button type="button" className="sg-go" onClick={() => onTour()}>
                        Replay the tour →
                      </button>
                    )}
                    {m.entry.how && (
                      <button type="button" className="sg-go is-how" onClick={() => onTour(m.entry!.id)}>
                        <span aria-hidden="true">✦</span> Show me how
                      </button>
                    )}
                    {m.entry.link && (
                      <Link
                        className="sg-go is-there"
                        href={m.entry.link.href}
                        onClick={onClose}
                        aria-label={`Take me there: ${m.entry.link.label}`}
                      >
                        Take me there →
                      </Link>
                    )}
                  </div>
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
