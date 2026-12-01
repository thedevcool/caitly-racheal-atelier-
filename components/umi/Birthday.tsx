"use client";

import { useEffect, useRef, useState } from "react";
import { Umi } from "@/components/tour/Umi";
import { isBirthday } from "@/lib/umiBirthday";
import { deviceVoice, type Speaking } from "./voice";

/** Open the party again from anywhere in the app (Tools → Birthday surprise) */
export const replayBirthday = () => dispatchEvent(new Event("umi-birthday"));

// (renamed on 1 Dec 2026 so this year's party shows once more)
const seenKey = () => `umi-birthday-seen-${new Date().getFullYear()}`;

const WISHES = [
  "Today is all about you, Oméa.",
  "May this year bring you light in every room, clients who adore your work, and ideas that come to you as easily as breathing.",
  "May everything you touch turn to gold, and every dream you’ve whispered find its way to you.",
  "Rest when you need to, celebrate everything, and never forget how brilliant you are.",
  "I’m so lucky to be your Umi. 생일 축하해요! 🎂✨",
];

/** What Umi says aloud (the Korean line is left to the screen) */
const SPOKEN = `Happy birthday, Oméa! ${WISHES.slice(0, -1).join(" ")} I’m so lucky to be your Umi.`;

type Stage = "wish" | "out" | "party";

/**
 * Oméa's birthday (1 December): the first time she opens the app that day,
 * Umi brings out a cake and asks her to make a wish and blow out the candle,
 * really blowing into her phone's microphone (or tapping the flame). Then the
 * party: confetti and fireworks, balloons, a little birthday tune on bells,
 * and Umi's wishes. Shown once a year by itself; Tools has it all day.
 */
export function Birthday({ delay = 0, serverVoice = true }: { delay?: number; serverVoice?: boolean }) {
  const [open, setOpen] = useState(false);
  const [stage, setStage] = useState<Stage>("wish");
  const [blow, setBlow] = useState(0); // how hard she's blowing, 0–1 (the flame bends)
  const [mic, setMic] = useState<"off" | "on" | "no">("off");
  const [reading, setReading] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const stream = useRef<MediaStream | null>(null);
  const tune = useRef<{ stop(): void } | null>(null);
  const speaking = useRef<Speaking | null>(null);
  const stageRef = useRef<Stage>("wish");
  stageRef.current = stage;

  useEffect(() => {
    const show = () => {
      setStage("wish");
      setBlow(0);
      setMic("off");
      setOpen(true);
    };
    const forced = new URLSearchParams(location.search).has("birthday");
    let seen = false;
    try {
      seen = localStorage.getItem(seenKey()) === "1";
    } catch {}
    // automated browsers (the tests) only see it when asked for, with ?birthday
    const auto = isBirthday() && !seen && !navigator.webdriver;
    const t = forced || auto ? setTimeout(show, delay) : undefined;
    addEventListener("umi-birthday", show);
    return () => {
      clearTimeout(t);
      removeEventListener("umi-birthday", show);
    };
  }, [delay]);

  const stopMic = () => {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  };

  const close = () => {
    // only once she's blown out the candle: closed before that, it comes back next time
    if (stageRef.current !== "wish")
      try {
        localStorage.setItem(seenKey(), "1");
      } catch {}
    stopMic();
    tune.current?.stop();
    speaking.current?.stop();
    setReading(false);
    setOpen(false);
  };

  useEffect(() => {
    if (!open) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && close();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => () => stopMic(), []);

  /** From her tap: phones only allow sound (and the microphone) that a tap started */
  const wake = () => {
    try {
      audio.current ??= new AudioContext();
      void audio.current.resume().catch(() => {});
    } catch {}
    return audio.current;
  };

  const blowOut = () => {
    if (stageRef.current !== "wish") return;
    stopMic();
    setBlow(1);
    setStage("out");
    setTimeout(() => {
      setStage("party");
      if (audio.current) tune.current = playTune(audio.current);
    }, 900);
  };

  /** Listen for her blowing into the microphone: a strong, steady rush of air */
  const listen = async () => {
    const ctx = wake();
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false },
      });
      stream.current = s;
      if (!ctx) throw new Error("no audio");
      await ctx.resume().catch(() => {});
      setMic("on");
      const src = ctx.createMediaStreamSource(s);
      const an = ctx.createAnalyser();
      an.fftSize = 1024;
      src.connect(an);
      const buf = new Float32Array(an.fftSize);
      const began = performance.now();
      let floor = 0;
      let samples = 0;
      let strong = 0;
      let last = began;
      const tick = (now: number) => {
        if (!stream.current || stageRef.current !== "wish") return src.disconnect();
        an.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        const rms = Math.sqrt(sum / buf.length);
        const dt = now - last;
        last = now;
        if (now - began < 500) {
          floor = (floor * samples + rms) / ++samples; // the room, before she blows
        } else {
          const need = Math.max(0.05, floor * 4);
          setBlow(Math.min(1, rms / (need * 1.5)));
          strong = rms > need ? strong + dt : Math.max(0, strong - dt / 2);
          if (strong > 350) {
            src.disconnect();
            return blowOut();
          }
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    } catch {
      setMic("no");
    }
  };

  /*
   * Umi's voice for the wishes is fetched as soon as the party starts, so when
   * she taps "Read it to me" it plays at once, inside her tap (phones only
   * play sound a tap started: a voice that arrives later is silently blocked).
   * Without it, the phone's own voice reads them, also straight from the tap.
   */
  const clip = useRef<string | null>(null); // the voice, as a blob URL
  useEffect(() => {
    if (stage !== "party" || !serverVoice || clip.current) return;
    let cancelled = false;
    void (async () => {
      try {
        const r = await fetch("/api/admin/umi/speak", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text: SPOKEN }),
        });
        if (r.status !== 200 || cancelled) return;
        const data = await r.blob();
        if (!cancelled) clip.current = URL.createObjectURL(data);
      } catch {}
    })();
    return () => {
      cancelled = true;
    };
  }, [stage, serverVoice]);

  const readAloud = () => {
    if (reading) {
      speaking.current?.stop();
      return setReading(false);
    }
    tune.current?.stop();
    // an audio element (not Web Audio), so it plays even with the phone on silent
    if (clip.current) {
      const el = new Audio(clip.current);
      const finish = () => setReading(false);
      el.onended = finish;
      el.onerror = finish;
      el.play().catch(finish);
      speaking.current = {
        done: Promise.resolve(),
        stop: () => {
          el.pause();
          finish();
        },
      };
      return setReading(true);
    }
    if (typeof speechSynthesis === "undefined") return;
    // the phone's own voice, started right here in her tap
    speechSynthesis.cancel();
    const voice = deviceVoice();
    const parts = SPOKEN.match(/[^.!?…]+[.!?…]*/g) ?? [SPOKEN];
    parts.forEach((part, i) => {
      const u = new SpeechSynthesisUtterance(part.trim());
      if (voice) u.voice = voice;
      u.lang = voice?.lang ?? "en-GB";
      u.rate = 0.9;
      u.pitch = 1.02;
      if (i === parts.length - 1) {
        u.onend = () => setReading(false);
        u.onerror = () => setReading(false);
      }
      speechSynthesis.speak(u); // queued one after another
    });
    speaking.current = {
      done: Promise.resolve(),
      stop: () => {
        speechSynthesis.cancel();
        setReading(false);
      },
    };
    setReading(true);
  };

  if (!open) return null;

  return (
    <div className={`ub is-${stage}`} role="dialog" aria-modal="true" aria-label="Happy birthday, Oméa">
      <div className="ub-glow" aria-hidden="true" />
      <Sparkles />
      {stage === "party" && <Party />}
      {stage === "party" && <Balloons />}

      <button type="button" className="ub-close" aria-label="Close" onClick={close}>
        ×
      </button>

      {stage !== "party" ? (
        <div className="ub-scene">
          <p className="ub-kicker">1 December · a very special day</p>
          <h2 className="ub-title">
            Happy birthday, <em>Oméa</em>
          </h2>
          <p className="ub-ask" aria-live="polite">
            {stage === "out"
              ? "Your wish is on its way ✨"
              : mic === "on"
                ? "Now blow into your phone, like a real candle…"
                : mic === "no"
                  ? "Close your eyes, make a wish, and tap the flame"
                  : "Close your eyes, make a wish… then blow out the candle"}
          </p>
          <Cake out={stage !== "wish"} blow={blow} onFlame={() => (wake(), blowOut())} />
          {stage === "wish" && (
            <div className="ub-actions">
              {mic === "off" && (
                <button type="button" className="ub-btn" onClick={() => void listen()}>
                  <span aria-hidden="true">🌬️</span> Blow out the candle
                </button>
              )}
              <button type="button" className="ub-link" onClick={() => (wake(), blowOut())}>
                {mic === "off" ? "or tap the flame" : "Tap the flame instead"}
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="ub-scene is-party">
          <div className="ub-umi">
            <PartyHat />
            <Umi size={84} talking={reading} />
          </div>
          <h2 className="ub-title is-big">
            Happy birthday, <em>Oméa!</em>
          </h2>
          <div className="ub-wishes">
            {WISHES.map((w, i) => (
              <p key={i} style={{ animationDelay: `${0.9 + i * 0.85}s` }}>
                {w}
              </p>
            ))}
          </div>
          <div className="ub-actions is-late">
            <button type="button" className="ub-btn" onClick={close}>
              Thank you, Umi 💛
            </button>
            <button type="button" className="ub-link" onClick={readAloud}>
              {reading ? "Stop" : "Read it to me"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function Cake({ out, blow, onFlame }: { out: boolean; blow: number; onFlame: () => void }) {
  return (
    <div className="ub-cake" style={{ "--blow": blow } as React.CSSProperties}>
      <button
        type="button"
        className="ub-flame-hit"
        aria-label="The candle’s flame: tap to blow it out"
        onClick={onFlame}
        disabled={out}
      >
        {!out ? (
          <span className="ub-flame" aria-hidden="true">
            <span className="ub-flame-core" />
          </span>
        ) : (
          <span className="ub-smoke" aria-hidden="true">
            <i />
            <i />
            <i />
          </span>
        )}
      </button>
      <svg viewBox="0 0 240 230" aria-hidden="true">
        <defs>
          <linearGradient id="ubCandle" x1="0" x2="1">
            <stop offset="0" stopColor="#f6e7c8" />
            <stop offset="0.5" stopColor="#fffaf0" />
            <stop offset="1" stopColor="#e9d3a8" />
          </linearGradient>
          <linearGradient id="ubTier" x1="0" x2="1">
            <stop offset="0" stopColor="#efd9cf" />
            <stop offset="0.45" stopColor="#fbefe8" />
            <stop offset="1" stopColor="#e3c6b8" />
          </linearGradient>
          <linearGradient id="ubTier2" x1="0" x2="1">
            <stop offset="0" stopColor="#f3e6d6" />
            <stop offset="0.45" stopColor="#fffaf2" />
            <stop offset="1" stopColor="#e6d3bb" />
          </linearGradient>
          <linearGradient id="ubGold" x1="0" x2="1">
            <stop offset="0" stopColor="#b8893f" />
            <stop offset="0.5" stopColor="#f3d79a" />
            <stop offset="1" stopColor="#a87a35" />
          </linearGradient>
        </defs>
        {/* candle */}
        <rect x="114" y="18" width="12" height="46" rx="3" fill="url(#ubCandle)" />
        <path d="M114 28l12-6M114 40l12-6M114 52l12-6" stroke="#e7b9a8" strokeWidth="2.4" />
        <line x1="120" y1="12" x2="120" y2="19" stroke="#3a2a1c" strokeWidth="1.6" strokeLinecap="round" />
        {/* top tier */}
        <rect x="72" y="62" width="96" height="58" rx="8" fill="url(#ubTier2)" />
        <path
          d="M72 70q0-8 8-8h80q8 0 8 8v6q-6 9-12 0t-12 0t-12 0t-12 0t-12 0t-12 0t-12 0t-14 0z"
          fill="#fffdf8"
        />
        <path d="M76 100h88" stroke="url(#ubGold)" strokeWidth="2" />
        <g fill="#f3d79a">
          <circle cx="92" cy="90" r="2" />
          <circle cx="120" cy="88" r="2.4" />
          <circle cx="148" cy="90" r="2" />
        </g>
        {/* bottom tier */}
        <rect x="40" y="118" width="160" height="78" rx="10" fill="url(#ubTier)" />
        <path
          d="M40 128q0-10 10-10h140q10 0 10 10v8q-7 11-14 0t-14 0t-14 0t-14 0t-14 0t-14 0t-14 0t-14 0t-14 0t-14 0t-18 0z"
          fill="#fbf3ee"
        />
        <path d="M44 172h152" stroke="url(#ubGold)" strokeWidth="2.4" />
        <g fill="#d99a8b" opacity="0.9">
          <path d="M70 150a6 6 0 1 1 8 0l-4 5z" />
          <path d="M120 152a6 6 0 1 1 8 0l-4 5z" />
          <path d="M170 150a6 6 0 1 1 8 0l-4 5z" />
        </g>
        {/* stand */}
        <rect x="24" y="196" width="192" height="8" rx="4" fill="url(#ubGold)" />
        <path d="M100 204h40l-8 18h-24z" fill="url(#ubGold)" />
      </svg>
    </div>
  );
}

function PartyHat() {
  return (
    <svg className="ub-hat" viewBox="0 0 40 46" aria-hidden="true">
      <path d="M20 4L36 42H4z" fill="#d99a8b" />
      <path d="M12 23l8 6 8-6M8 33l12 7 12-7" stroke="#f3d79a" strokeWidth="2.4" fill="none" />
      <circle cx="20" cy="5" r="4.5" fill="#f3d79a" />
    </svg>
  );
}

function Balloons() {
  const colours = ["#d9b77c", "#e8a598", "#f3e3c7", "#c98f86", "#e9cf94"];
  return (
    <div className="ub-balloons" aria-hidden="true">
      {colours.map((c, i) => (
        <span
          key={i}
          style={
            {
              "--c": c,
              left: `${8 + i * 21}%`,
              animationDelay: `${0.2 + (i % 3) * 0.7}s`,
              animationDuration: `${7 + (i % 2) * 2}s`,
            } as React.CSSProperties
          }
        />
      ))}
    </div>
  );
}

/** Soft gold specks drifting while she makes her wish */
function Sparkles() {
  return (
    <div className="ub-specks" aria-hidden="true">
      {Array.from({ length: 22 }, (_, i) => (
        <i
          key={i}
          style={{
            left: `${(i * 37) % 100}%`,
            top: `${(i * 53) % 100}%`,
            animationDelay: `${(i % 7) * 0.6}s`,
          }}
        />
      ))}
    </div>
  );
}

/** Confetti and fireworks, drawn on a canvas */
function Party() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const dpr = Math.min(2, devicePixelRatio || 1);
    const size = () => {
      c.width = innerWidth * dpr;
      c.height = innerHeight * dpr;
    };
    size();
    addEventListener("resize", size);
    const W = () => c.width;
    const H = () => c.height;
    const colours = ["#f3d79a", "#d9b77c", "#e8a598", "#fff6e6", "#c98f86", "#f6e7c8", "#b8893f"];
    type P = {
      x: number;
      y: number;
      vx: number;
      vy: number;
      r: number;
      a: number;
      va: number;
      c: string;
      kind: 0 | 1 | 2; // ribbon, dot, spark
      life: number;
    };
    const ps: P[] = [];
    const pick = () => colours[Math.floor(Math.random() * colours.length)];
    const confetti = (n: number, fromTop: boolean) => {
      for (let i = 0; i < n; i++)
        ps.push({
          x: fromTop ? Math.random() * W() : W() / 2 + (Math.random() - 0.5) * 60 * dpr,
          y: fromTop ? -20 * dpr : H() * 0.55,
          vx: (Math.random() - 0.5) * (fromTop ? 2 : 18) * dpr,
          vy: fromTop ? (2 + Math.random() * 3) * dpr : -(10 + Math.random() * 12) * dpr,
          r: (4 + Math.random() * 5) * dpr,
          a: Math.random() * Math.PI,
          va: (Math.random() - 0.5) * 0.3,
          c: pick(),
          kind: Math.random() < 0.7 ? 0 : 1,
          life: 1,
        });
    };
    const firework = () => {
      const x = W() * (0.15 + Math.random() * 0.7);
      const y = H() * (0.12 + Math.random() * 0.3);
      const c0 = pick();
      for (let i = 0; i < 60; i++) {
        const t = (i / 60) * Math.PI * 2;
        const s = (2.5 + Math.random() * 3.5) * dpr;
        ps.push({
          x,
          y,
          vx: Math.cos(t) * s,
          vy: Math.sin(t) * s,
          r: 2 * dpr,
          a: 0,
          va: 0,
          c: c0,
          kind: 2,
          life: 1,
        });
      }
    };
    confetti(calm ? 40 : 160, false);
    const shows: number[] = [];
    if (!calm) {
      for (let i = 0; i < 9; i++) shows.push(window.setTimeout(firework, 500 + i * 650));
      shows.push(window.setInterval(() => confetti(12, true), 400));
      shows.push(window.setTimeout(() => clearInterval(shows[shows.length - 1]), 9000));
    }
    let raf = 0;
    const draw = () => {
      g.clearRect(0, 0, W(), H());
      for (let i = ps.length - 1; i >= 0; i--) {
        const p = ps[i];
        p.x += p.vx;
        p.y += p.vy;
        if (p.kind === 2) {
          p.vx *= 0.96;
          p.vy = p.vy * 0.96 + 0.05 * dpr;
          p.life -= 0.014;
        } else {
          p.vx *= 0.985;
          p.vy = Math.min(p.vy + 0.25 * dpr, 4 * dpr);
          p.a += p.va;
          if (p.y > H() + 30) p.life = 0;
        }
        if (p.life <= 0) {
          ps.splice(i, 1);
          continue;
        }
        g.globalAlpha = Math.max(0, Math.min(1, p.life));
        g.fillStyle = p.c;
        if (p.kind === 0) {
          g.save();
          g.translate(p.x, p.y);
          g.rotate(p.a);
          g.fillRect(-p.r / 2, -p.r, p.r, p.r * 2 * Math.abs(Math.cos(p.a * 2)) + 1);
          g.restore();
        } else {
          g.beginPath();
          g.arc(p.x, p.y, p.kind === 2 ? p.r * p.life + 0.5 : p.r / 2, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.globalAlpha = 1;
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => {
      cancelAnimationFrame(raf);
      shows.forEach((s) => (clearTimeout(s), clearInterval(s)));
      removeEventListener("resize", size);
    };
  }, []);
  return <canvas className="ub-party" ref={canvas} aria-hidden="true" />;
}

/** "Happy Birthday to You" on soft bells, with a sparkle at the start */
function playTune(ctx: AudioContext): { stop(): void } {
  const out = ctx.createGain();
  out.gain.value = 0.22;
  out.connect(ctx.destination);
  const N: Record<string, number> = {
    G4: 392,
    A4: 440,
    B4: 493.88,
    C5: 523.25,
    D5: 587.33,
    E5: 659.25,
    F5: 698.46,
    G5: 783.99,
  };
  const song: [string, number][] = [
    ["G4", 0.75],
    ["G4", 0.25],
    ["A4", 1],
    ["G4", 1],
    ["C5", 1],
    ["B4", 2],
    ["G4", 0.75],
    ["G4", 0.25],
    ["A4", 1],
    ["G4", 1],
    ["D5", 1],
    ["C5", 2],
    ["G4", 0.75],
    ["G4", 0.25],
    ["G5", 1],
    ["E5", 1],
    ["C5", 1],
    ["B4", 1],
    ["A4", 2],
    ["F5", 0.75],
    ["F5", 0.25],
    ["E5", 1],
    ["C5", 1],
    ["D5", 1],
    ["C5", 3],
  ];
  const bell = (f: number, at: number, len: number, vol = 1) => {
    for (const [mult, v] of [
      [1, 0.6],
      [2, 0.18],
      [3.01, 0.06],
    ]) {
      const o = ctx.createOscillator();
      const e = ctx.createGain();
      o.type = "sine";
      o.frequency.value = f * mult;
      e.gain.setValueAtTime(0.0001, at);
      e.gain.exponentialRampToValueAtTime(v * vol, at + 0.015);
      e.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(0.6, len * 1.6));
      o.connect(e).connect(out);
      o.start(at);
      o.stop(at + Math.max(0.7, len * 1.7));
    }
  };
  const start = ctx.currentTime + 0.05;
  // a sparkle first
  [1567.98, 2093, 2637, 3135.96].forEach((f, i) => bell(f, start + i * 0.07, 0.4, 0.35));
  let t = start + 0.8;
  const beat = 0.42;
  for (const [n, b] of song) {
    bell(N[n], t, b * beat);
    t += b * beat;
  }
  return {
    stop() {
      out.gain.setTargetAtTime(0, ctx.currentTime, 0.08);
    },
  };
}
