"use client";

import { useEffect, useRef, useState } from "react";
import { Umi } from "@/components/tour/Umi";
import { listen, say, type Listening, type Speaking } from "./voice";

type Phase = "listening" | "thinking" | "speaking" | "paused" | "muted";
type Line = { id: number; from: "you" | "umi"; text: string };

const LABEL: Record<Phase, string> = {
  listening: "I’m listening…",
  thinking: "Thinking…",
  speaking: "Tap me to interrupt",
  paused: "Tap me to talk",
  muted: "Microphone off",
};

/** Words made ready to be read aloud */
const spoken = (t: string) =>
  t
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#`>~]/g, "")
    .replace(/\s*\n+\s*/g, ". ")
    .trim();

/**
 * Voice chat, like Claude's: she talks, Umi answers out loud in a calm voice
 * and listens again, hands-free. The conversation is written out as it goes
 * (and saved to the chat). Tap Umi to finish talking or to interrupt; the
 * microphone button mutes and unmutes; End closes it.
 */
export function VoiceChat({
  ask,
  hear,
  serverVoice,
  onClose,
}: {
  /** send what she said to Umi; resolves to the reply's text */
  ask: (text: string) => Promise<string | null>;
  hear: boolean;
  serverVoice: boolean;
  onClose: () => void;
}) {
  const [phase, setPhase] = useState<Phase>("listening");
  const [level, setLevel] = useState(0);
  const [lines, setLines] = useState<Line[]>([]);
  const [live, setLive] = useState(""); // her words so far, while she talks
  const [hint, setHint] = useState<string | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const listening = useRef<Listening | null>(null);
  const speaking = useRef<Speaking | null>(null);
  const alive = useRef(true);
  const muted = useRef(false);
  const [mutedView, setMutedView] = useState(false);
  const quiet = useRef(0); // listens in a row with nothing said
  const n = useRef(0);
  const asking = useRef(ask);
  asking.current = ask;
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: "smooth" });
  }, [lines, live]);

  const add = (from: Line["from"], text: string) => setLines((l) => [...l, { id: n.current++, from, text }]);

  const start = async () => {
    if (!alive.current || muted.current) return;
    setPhase("listening");
    setProblem(null);
    setHint(null);
    setLive("");
    const l = listen({
      hear,
      auto: true,
      onLevel: setLevel,
      onWords: setLive,
      onProblem: setProblem,
      onHint: setHint,
    });
    listening.current = l;
    const text = await l.result;
    listening.current = null;
    setLive("");
    setHint(null);
    if (!alive.current || muted.current) return;
    if (text === null) return setPhase("paused");
    if (!text) {
      // nothing said: listen once more, then rest until she taps
      if (++quiet.current >= 2) return setPhase("paused");
      return void start();
    }
    quiet.current = 0;
    add("you", text);
    setPhase("thinking");
    const reply = await asking.current(text);
    if (!alive.current) return;
    if (!reply) {
      setProblem("I couldn’t answer just now. Tap me to try again.");
      return setPhase("paused");
    }
    add("umi", reply);
    setPhase("speaking");
    const s = say(spoken(reply), serverVoice);
    speaking.current = s;
    await s.done;
    speaking.current = null;
    if (alive.current && !muted.current) void start();
    else if (alive.current) setPhase("muted");
  };

  useEffect(() => {
    alive.current = true;
    void start();
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", key);
    return () => {
      alive.current = false;
      removeEventListener("keydown", key);
      listening.current?.cancel();
      speaking.current?.stop();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const tap = () => {
    if (phase === "listening")
      listening.current?.stop(); // she's finished
    else if (phase === "speaking")
      speaking.current?.stop(); // interrupt: listens again
    else if (phase === "paused") {
      quiet.current = 0;
      void start();
    }
  };

  const toggleMute = () => {
    if (muted.current) {
      muted.current = false;
      setMutedView(false);
      quiet.current = 0;
      if (phase === "muted" || phase === "paused") void start();
    } else {
      muted.current = true;
      setMutedView(true);
      listening.current?.cancel();
      // Umi finishes what it's saying; it just won't listen
      if (phase !== "speaking" && phase !== "thinking") setPhase("muted");
    }
  };
  const isMuted = phase === "muted" || mutedView;

  return (
    <div className="uv" role="dialog" aria-modal="true" aria-label="Voice chat with Umi">
      <div className="uv-stage">
        <button
          type="button"
          className={`uv-orb is-${phase}`}
          style={{ "--lv": level } as React.CSSProperties}
          onClick={tap}
          aria-label={
            phase === "listening"
              ? "I’ve finished talking"
              : phase === "speaking"
                ? "Interrupt Umi"
                : phase === "paused"
                  ? "Talk to Umi"
                  : phase === "muted"
                    ? "Microphone is off"
                    : "Umi is thinking"
          }
          disabled={phase === "thinking" || phase === "muted"}
        >
          <span className="uv-ring" aria-hidden="true" />
          <span className="uv-ring is-2" aria-hidden="true" />
          <Umi size={96} talking={phase === "speaking"} />
        </button>
        <p className="uv-state" aria-live="polite">
          {hint && phase === "listening" ? hint : LABEL[phase]}
        </p>
      </div>

      <div className="uv-transcript" ref={scroller} aria-live="polite">
        {!lines.length && !live && (
          <p className="uv-empty">Say anything: what to change on your site, an idea, a question.</p>
        )}
        {lines.map((l) => (
          <p key={l.id} className={l.from === "you" ? "uv-you" : "uv-umi"}>
            {l.text}
          </p>
        ))}
        {live && <p className="uv-you is-live">{live}</p>}
        {problem && <p className="uv-problem">{problem}</p>}
      </div>

      <div className="uv-bar">
        <button
          type="button"
          className={`uv-mic${isMuted ? " is-off" : ""}`}
          aria-pressed={isMuted}
          aria-label={isMuted ? "Turn the microphone on" : "Mute the microphone"}
          onClick={toggleMute}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <rect x="9" y="3.5" width="6" height="11" rx="3" />
            <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />
            {isMuted && <path d="M4 4l16 16" />}
          </svg>
        </button>
        <button type="button" className="uv-end" onClick={onClose}>
          End
        </button>
      </div>
    </div>
  );
}
