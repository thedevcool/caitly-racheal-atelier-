"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { askUmiAction, forgetUmiAnswer, umiHasAi } from "@/app/admin/actions/umi";
import { answer, CATS, GUIDE, type GuideCat, type GuideEntry } from "@/lib/guide";
import { Umi } from "./Umi";
import "./tour.css";

/** topics: "all" shows the groups; a group id shows that group's questions */
type Msg = {
  id: number;
  from: "umi" | "you";
  text?: string;
  /** a guidebook answer, shown in full */
  entry?: GuideEntry;
  /** an AI answer's matching topic: just its buttons */
  acts?: GuideEntry;
  /** an AI answer Umi has learned (or answered from): "Not right?" forgets it */
  memoryId?: string;
  /** an AI answer (gets the "Not right?" link) */
  ai?: boolean;
  topics?: "all" | GuideCat;
};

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
  const [ai, setAi] = useState(false); // is Umi's AI switched on (AI_API_KEY)?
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
    umiHasAi()
      .then(setAi)
      .catch(() => setAi(false));
  }, []);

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

  // Free-form questions: Umi's AI when it's on (with the chat so far), else the guidebook
  const askFree = async (text: string) => {
    if (!ai) return ask(text, answer(text));
    const history = [...msgs, { id: -1, from: "you" as const, text }]
      .filter((m) => m.text && !m.topics)
      .map((m) => ({ from: m.from, text: m.text! }));
    setMsgs((m) => [...m, { id: n.current++, from: "you", text }]);
    setTyping(true);
    const reply = await askUmiAction(history).catch(() => null);
    setTyping(false);
    if (!reply) {
      // the AI couldn't answer just now: fall back to the guidebook
      const entry = answer(text);
      setMsgs((m) => [
        ...m,
        entry
          ? { id: n.current++, from: "umi", entry }
          : { id: n.current++, from: "umi", text: "I couldn’t think just now. Here’s what I can help with:" },
        ...(entry ? [] : [{ id: n.current++, from: "umi" as const, topics: "all" as const }]),
      ]);
      return;
    }
    const acts = reply.topic ? GUIDE.find((g) => g.id === reply.topic) : undefined;
    setMsgs((m) => [
      ...m,
      { id: n.current++, from: "umi", text: reply.text, acts, ai: true, memoryId: reply.memoryId },
    ]);
  };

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

  // An answer's ways forward: replay the tour, "Show me how", "Take me there"
  function Acts({ e }: { e: GuideEntry }) {
    return (
      <div className="sg-acts">
        {e.id === "tour" && (
          <button type="button" className="sg-go" onClick={() => onTour()}>
            Replay the tour →
          </button>
        )}
        {e.how && (
          <button type="button" className="sg-go is-how" onClick={() => onTour(e.id)}>
            <span aria-hidden="true">✦</span> Show me how
          </button>
        )}
        {e.link && (
          <Link
            className="sg-go is-there"
            href={e.link.href}
            onClick={onClose}
            aria-label={`Take me there: ${e.link.label}`}
          >
            Take me there →
          </Link>
        )}
      </div>
    );
  }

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
              {m.text && <p className="sg-text">{m.text}</p>}
              {m.acts && <Acts e={m.acts} />}
              {m.ai && (
                <button
                  type="button"
                  className="sg-wrong"
                  onClick={() => {
                    if (m.memoryId) void forgetUmiAnswer(m.memoryId).catch(() => {});
                    setMsgs((all) => [
                      ...all.map((x) => (x.id === m.id ? { ...x, ai: false } : x)),
                      {
                        id: n.current++,
                        from: "umi",
                        text: "Thank you! I’ve forgotten that answer, so I won’t repeat it. Could you ask me another way, or pick a topic?",
                      },
                      { id: n.current++, from: "umi", topics: "all" },
                    ]);
                  }}
                >
                  Not right?
                </button>
              )}
              {m.entry && (
                <>
                  <p className="sg-q">{m.entry.q}</p>
                  <ol>
                    {m.entry.steps.map((s) => (
                      <li key={s}>{s}</li>
                    ))}
                  </ol>
                  <Acts e={m.entry} />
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
          void askFree(text);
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
          placeholder={ai ? "Ask me anything about your site…" : "Ask me how to…"}
          autoComplete="off"
        />
        <button type="submit" aria-label="Ask">
          ↑
        </button>
      </form>
    </div>
  );
}
