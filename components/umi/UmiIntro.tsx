"use client";

import { useEffect, useRef, useState } from "react";
import { Umi } from "@/components/tour/Umi";
import { TAGLINE } from "./UmiSplash";

const SEEN = "umi-intro-seen";

type Card = { title: string; text: string; icon: string; tone: string };
const CARDS: Card[] = [
  {
    title: "Hi Oméa, I’m Umi 우미",
    text: "Your personal AI, made just for you. I’m here whenever you need me, day or night.",
    icon: "✦",
    tone: "gold",
  },
  {
    title: "Ask me anything",
    text: "Your portfolio, your brand, UGC ideas, scripts, captions… Show me a picture, or tap the mic and just talk to me.",
    icon: "💬",
    tone: "rose",
  },
  {
    title: "I can do it for you",
    text: "Tell me what to change on your site and I’ll do it, then show you a snap to check. Perfect, or a tweak? Just say. I can even paint pictures.",
    icon: "🪄",
    tone: "gold",
  },
  {
    title: "Your chats stay with you",
    text: "Tap ☰ to see every chat we’ve had, and pick up right where we left off.",
    icon: "🗂️",
    tone: "sage",
  },
  {
    title: "Tools, one tap away",
    text: "My Portfolio opens your website’s admin right here. CaitlyGen opens your AI UGC studio.",
    icon: "🧰",
    tone: "rose",
  },
  {
    title: "Keep me close",
    text: "Put me on your Home Screen from ☰, and I’ll open like any app. Ready?",
    icon: "📱",
    tone: "gold",
  },
];

/** Open the intro again from anywhere in the app (Tools → Watch the intro) */
export const replayIntro = () => dispatchEvent(new Event("umi-intro"));

/**
 * Sliding intro cards: shown the first time she opens the Umi app, and any
 * time later from Tools → Watch the intro. Swipe, or use Next / Back.
 */
export function UmiIntro({ delay = 0 }: { delay?: number }) {
  const [open, setOpen] = useState(false);
  const [i, setI] = useState(0);
  const track = useRef<HTMLDivElement>(null);
  const next = useRef<HTMLButtonElement>(null);
  // Next/Back slide the track; while that slide runs, its scroll events are ignored
  const sliding = useRef(false);
  const settle = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    let seen = true;
    try {
      seen = localStorage.getItem(SEEN) === "1";
    } catch {}
    const t = seen ? undefined : setTimeout(() => setOpen(true), delay);
    const again = () => {
      setI(0);
      setOpen(true);
    };
    addEventListener("umi-intro", again);
    return () => {
      clearTimeout(t);
      removeEventListener("umi-intro", again);
    };
  }, [delay]);

  // Keep the visible card and the dots in step (swipes scroll the track)
  useEffect(() => {
    if (!open) return;
    const el = track.current;
    if (!el) return;
    if (Math.round(el.scrollLeft / el.clientWidth) === i) return; // a swipe already got there
    sliding.current = true;
    el.scrollTo({
      left: i * el.clientWidth,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
    clearTimeout(settle.current);
    settle.current = setTimeout(() => (sliding.current = false), 600);
    next.current?.focus({ preventScroll: true });
  }, [i, open]);

  const close = () => {
    try {
      localStorage.setItem(SEEN, "1");
    } catch {}
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") setI((x) => Math.min(CARDS.length - 1, x + 1));
      else if (e.key === "ArrowLeft") setI((x) => Math.max(0, x - 1));
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [open]);

  if (!open) return null;
  const last = i === CARDS.length - 1;
  return (
    <div className="ui" role="dialog" aria-modal="true" aria-labelledby="ui-title">
      <div className="ui-sheet">
        <button type="button" className="ui-skip" onClick={close}>
          {last ? "Close" : "Skip"}
        </button>
        <div
          ref={track}
          className="ui-track"
          onScroll={(e) => {
            // A swipe: once it comes to rest, follow it with the dots
            if (sliding.current) return;
            const el = e.currentTarget;
            clearTimeout(settle.current);
            settle.current = setTimeout(() => {
              const at = Math.round(el.scrollLeft / el.clientWidth);
              setI((x) => (x === at ? x : at));
            }, 120);
          }}
        >
          {CARDS.map((c, n) => (
            <section
              key={c.title}
              className={`ui-card tone-${c.tone}${n === i ? " is-on" : ""}`}
              aria-hidden={n !== i}
              aria-roledescription="slide"
              aria-label={`${n + 1} of ${CARDS.length}`}
            >
              <div className="ui-art" aria-hidden="true">
                <span className="ui-umi">
                  <Umi size={92} talking={n === i} />
                </span>
                <span className="ui-icon">{c.icon}</span>
                <i className="us-spark s1" />
                <i className="us-spark s4" />
              </div>
              <h2 id={n === i ? "ui-title" : undefined}>{c.title}</h2>
              <p>{c.text}</p>
              {n === 0 && <p className="ui-tag">{TAGLINE}</p>}
            </section>
          ))}
        </div>
        <div className="ui-dots" role="tablist" aria-label="Intro cards">
          {CARDS.map((c, n) => (
            <button
              key={c.title}
              type="button"
              role="tab"
              aria-selected={n === i}
              aria-label={`Card ${n + 1}: ${c.title}`}
              className={n === i ? "is-on" : undefined}
              onClick={() => setI(n)}
            />
          ))}
        </div>
        <div className="ui-acts">
          {i > 0 ? (
            <button type="button" className="ui-back" onClick={() => setI(i - 1)}>
              Back
            </button>
          ) : (
            <span />
          )}
          <button ref={next} type="button" className="ui-next" onClick={() => (last ? close() : setI(i + 1))}>
            {last ? "Let’s begin ✦" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
