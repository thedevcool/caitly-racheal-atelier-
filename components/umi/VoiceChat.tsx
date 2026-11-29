"use client";

import { useEffect, useRef, useState } from "react";
import { Umi } from "@/components/tour/Umi";
import { listen, say, type Listening, type Speaking } from "./voice";

type Phase = "listening" | "thinking" | "speaking" | "paused";

const LABEL: Record<Phase, string> = {
  listening: "I’m listening…",
  thinking: "Thinking…",
  speaking: "Tap to interrupt",
  paused: "Tap Umi to talk",
};

/** Words made ready to be read aloud */
const spoken = (t: string) =>
  t
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#`>~]/g, "")
    .replace(/\s*\n+\s*/g, ". ")
    .trim();

/**
 * Voice chat: she talks, Umi answers out loud in a calm voice, and listens
 * again, hands-free. Everything said is also written into the chat (and its
 * history). Tap Umi to finish talking, to interrupt, or to start again.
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
  const [you, setYou] = useState("");
  const [umi, setUmi] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const listening = useRef<Listening | null>(null);
  const speaking = useRef<Speaking | null>(null);
  const alive = useRef(true);
  const quiet = useRef(0); // listens in a row with nothing said
  // the latest `ask` (it knows the chat so far); the loop below outlives renders
  const asking = useRef(ask);
  asking.current = ask;

  const start = async () => {
    if (!alive.current) return;
    setPhase("listening");
    setProblem(null);
    setYou("");
    const l = listen({ hear, auto: true, onLevel: setLevel, onWords: setYou, onProblem: setProblem });
    listening.current = l;
    const text = await l.result;
    listening.current = null;
    if (!alive.current) return;
    if (text === null) return setPhase("paused");
    if (!text) {
      // nothing said: listen once more, then rest until she taps
      if (++quiet.current >= 2) return setPhase("paused");
      return void start();
    }
    quiet.current = 0;
    setYou(text);
    setUmi("");
    setPhase("thinking");
    const reply = await asking.current(text);
    if (!alive.current) return;
    if (!reply) {
      setProblem("I couldn’t think just now. Tap me to try again.");
      return setPhase("paused");
    }
    setUmi(reply);
    setPhase("speaking");
    const s = say(spoken(reply), serverVoice);
    speaking.current = s;
    await s.done;
    speaking.current = null;
    if (alive.current) void start();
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

  return (
    <div className="uv" role="dialog" aria-modal="true" aria-label="Voice chat with Umi">
      <p className="uv-state" aria-live="polite">
        {LABEL[phase]}
      </p>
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
                : "Umi is thinking"
        }
        disabled={phase === "thinking"}
      >
        <span className="uv-ring" aria-hidden="true" />
        <span className="uv-ring is-2" aria-hidden="true" />
        <Umi size={120} talking={phase === "speaking"} />
      </button>
      <div className="uv-words">
        {you && <p className="uv-you">{you}</p>}
        {umi && <p className="uv-umi">{umi}</p>}
        {problem && <p className="uv-problem">{problem}</p>}
      </div>
      <button type="button" className="uv-end" onClick={onClose}>
        End voice chat
      </button>
    </div>
  );
}
