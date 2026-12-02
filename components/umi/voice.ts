"use client";

/**
 * The Umi app's ears and voice, in the browser (pictures: ./files.ts).
 *
 * - listen: records her until she stops talking (or taps), then the server
 *   writes it down (Groq/Gemini). Without those, the browser's own speech
 *   recognition listens instead, where it has one.
 * - say: Umi's calm voice from the server (Gemini), or the device's own
 *   gentlest voice, read slowly.
 */

/* ---------- Listening ---------- */

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult:
    ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
};

const Recognizer = (): (new () => Recognition) | null => {
  if (typeof window === "undefined") return null;
  const w = window as unknown as Record<string, unknown>;
  return (w.SpeechRecognition || w.webkitSpeechRecognition || null) as (new () => Recognition) | null;
};

const canRecord = () =>
  typeof window !== "undefined" &&
  !!navigator.mediaDevices?.getUserMedia &&
  typeof MediaRecorder !== "undefined";

/** Can this device talk to Umi? `hear`: the server can write down recordings. */
export function canListen(hear: boolean) {
  return (hear && canRecord()) || !!Recognizer();
}

export type Listening = {
  /** what she said ("" when nothing), or null when it failed */
  result: Promise<string | null>;
  /** finish now (keep what she said) */
  stop(): void;
  /** stop and throw it away */
  cancel(): void;
};

export type ListenOptions = {
  hear: boolean;
  /** stop by itself when she stops talking */
  auto?: boolean;
  /** 0–1, many times a second, to animate Umi */
  onLevel?: (level: number) => void;
  /** words so far (browser recognition only) */
  onWords?: (text: string) => void;
  /** why it failed, in plain words */
  onProblem?: (message: string) => void;
  /** a gentle hint, e.g. that she should tap when she's finished */
  onHint?: (message: string) => void;
};

const MIC_BLOCKED =
  "I can’t hear you: please allow the microphone for this site (in your browser’s settings), then try again.";

export function listen(o: ListenOptions): Listening {
  if (o.hear && canRecord()) return record(o);
  const R = Recognizer();
  if (R) return recognise(R, o);
  o.onProblem?.("This browser can’t listen. Try Chrome or Safari, or type to me instead.");
  return { result: Promise.resolve(null), stop() {}, cancel() {} };
}

function record(o: ListenOptions): Listening {
  let stopper = () => {};
  let cancelled = false;
  const result = new Promise<string | null>((resolve) => {
    (async () => {
      let stream: MediaStream;
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        });
      } catch {
        o.onProblem?.(MIC_BLOCKED);
        return resolve(null);
      }
      const type = ["audio/webm;codecs=opus", "audio/mp4", "audio/ogg;codecs=opus", "audio/webm"].find((t) =>
        MediaRecorder.isTypeSupported?.(t),
      );
      const rec = new MediaRecorder(stream, {
        ...(type ? { mimeType: type } : {}),
        audioBitsPerSecond: 32000,
      });
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

      // Hearing her: a level meter, and "she's finished" after a pause. The
      // meter is the one woken by her tap (iPhone keeps a meter started later silent).
      const ctx = meter() ?? new AudioContext();
      await ctx.resume().catch(() => {});
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 1024;
      const source = ctx.createMediaStreamSource(stream);
      source.connect(analyser);
      const buf = new Float32Array(analyser.fftSize);
      const started = performance.now();
      let spoke = 0; // when she last spoke
      let heard = false;
      let loudest = 0;
      let floor = 1; // the room's own noise, learned in the first moments
      let deaf = false; // this phone gives no meter: she taps when she's finished
      let raf = 0;
      const tick = () => {
        analyser.getFloatTimeDomainData(buf);
        let sum = 0;
        for (const v of buf) sum += v * v;
        const level = Math.min(1, Math.sqrt(sum / buf.length) * 8);
        o.onLevel?.(level);
        const now = performance.now();
        loudest = Math.max(loudest, level);
        if (now - started < 600) floor = Math.min(floor, Math.max(level, 0.005));
        if (!deaf && now - started > 1500 && loudest < 0.002) {
          deaf = true;
          o.onHint?.("Tap me when you’ve finished");
        }
        if (level > Math.max(0.08, floor * 2.5)) {
          spoke = now;
          heard = true;
        }
        if (
          now - started > 60000 || // a minute at most
          (o.auto && !deaf && heard && now - spoke > 1400) || // a pause: she's finished
          (o.auto && !deaf && !heard && now - started > 12000) // nothing at all
        )
          return finish();
        raf = requestAnimationFrame(tick);
      };
      const finish = () => {
        cancelAnimationFrame(raf);
        if (rec.state !== "inactive") rec.stop();
      };
      stopper = finish;
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        source.disconnect();
        if (ctx !== meter()) void ctx.close().catch(() => {});
        o.onLevel?.(0);
        if (cancelled) return resolve(null);
        if (!heard && !deaf && o.auto) return resolve("");
        const audio = new Blob(chunks, { type: (rec.mimeType || type || "audio/webm").split(";")[0] });
        if (audio.size < 1500) return resolve("");
        const form = new FormData();
        form.append("audio", audio);
        try {
          const r = await fetch("/api/admin/umi/listen", { method: "POST", body: form });
          if (r.status === 422) return resolve("");
          if (!r.ok) throw new Error();
          resolve(((await r.json()) as { text?: string }).text?.trim() ?? "");
        } catch {
          o.onProblem?.("I couldn’t catch that just now. Please try again.");
          resolve(null);
        }
      };
      rec.start(250);
      raf = requestAnimationFrame(tick);
    })();
  });
  return {
    result,
    stop: () => stopper(),
    cancel: () => {
      cancelled = true;
      stopper();
    },
  };
}

function recognise(R: new () => Recognition, o: ListenOptions): Listening {
  const r = new R();
  r.lang = navigator.language || "en-GB";
  r.interimResults = true;
  r.continuous = !o.auto;
  let text = "";
  let cancelled = false;
  let pulse = 0;
  const result = new Promise<string | null>((resolve) => {
    r.onresult = (e) => {
      text = Array.from(e.results)
        .map((x) => x[0]?.transcript ?? "")
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      o.onWords?.(text);
      o.onLevel?.(0.6);
      clearTimeout(pulse);
      pulse = window.setTimeout(() => o.onLevel?.(0.1), 250);
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") o.onProblem?.(MIC_BLOCKED);
    };
    r.onend = () => {
      o.onLevel?.(0);
      resolve(cancelled ? null : text);
    };
    try {
      r.start();
    } catch {
      resolve(null);
    }
  });
  return {
    result,
    stop: () => r.stop(),
    cancel: () => {
      cancelled = true;
      r.abort();
    },
  };
}

/* ---------- Umi's voice ---------- */

let player: HTMLAudioElement | null = null;

/** One audio meter for listening, woken by her tap (iPhone only lets a tap start it) */
let meterCtx: AudioContext | null = null;
const meter = () => meterCtx;

/** Call from a tap, before Umi first speaks: phones only play sound a tap allowed. */
export function wakeVoice() {
  try {
    meterCtx ??= new AudioContext();
    void meterCtx.resume().catch(() => {});
  } catch {}
  try {
    player ??= new Audio();
    // a moment of silence, played from the tap, unlocks later playback (iPhone)
    const silent = new Blob([silentWav()], { type: "audio/wav" });
    player.src = URL.createObjectURL(silent);
    void player.play().catch(() => {});
    speechSynthesis?.speak(new SpeechSynthesisUtterance(""));
  } catch {}
}

function silentWav() {
  const b = new DataView(new ArrayBuffer(44 + 200));
  const s = (o: number, t: string) => [...t].forEach((c, i) => b.setUint8(o + i, c.charCodeAt(0)));
  s(0, "RIFF");
  b.setUint32(4, 36 + 200, true);
  s(8, "WAVE");
  s(12, "fmt ");
  b.setUint32(16, 16, true);
  b.setUint16(20, 1, true);
  b.setUint16(22, 1, true);
  b.setUint32(24, 8000, true);
  b.setUint32(28, 16000, true);
  b.setUint16(32, 2, true);
  b.setUint16(34, 16, true);
  s(36, "data");
  b.setUint32(40, 200, true);
  return b.buffer;
}

/** The gentlest voice this device has (for when the server's voice isn't on) */
export function deviceVoice(): SpeechSynthesisVoice | null {
  const voices = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().startsWith("en"));
  const liked = [
    /samantha/i,
    /serena/i,
    /karen/i,
    /moira/i,
    /tessa/i,
    /aria/i,
    /jenny/i,
    /libby/i,
    /sonia/i,
    /google uk english female/i,
    /female/i,
  ];
  for (const like of liked) {
    const v = voices.find((x) => like.test(x.name));
    if (v) return v;
  }
  return voices.find((v) => /en-GB/i.test(v.lang)) ?? voices[0] ?? null;
}

export type Speaking = { done: Promise<void>; stop(): void };

/** Umi says it. `serverVoice`: try Umi's own voice first. */
export function say(text: string, serverVoice: boolean): Speaking {
  let stopped = false;
  let stop = () => {
    stopped = true;
  };
  const done = (async () => {
    if (serverVoice) {
      try {
        const r = await fetch("/api/admin/umi/speak", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ text }),
        });
        if (stopped) return;
        if (r.status === 200) {
          const url = URL.createObjectURL(await r.blob());
          player ??= new Audio();
          const p = player;
          p.src = url;
          await new Promise<void>((resolve) => {
            stop = () => {
              stopped = true;
              p.pause();
              resolve();
            };
            p.onended = () => resolve();
            p.onerror = () => resolve();
            p.play().catch(() => resolve());
          });
          URL.revokeObjectURL(url);
          return;
        }
      } catch {}
    }
    if (stopped || typeof speechSynthesis === "undefined") return;
    // The device's own voice, slow and soft. Long replies are read in sentences
    // (some phones stop reading after about 15 seconds of one utterance).
    const parts = text.match(/[^.!?…]+[.!?…]*/g) ?? [text];
    const voice = deviceVoice();
    for (const part of parts) {
      if (stopped || !part.trim()) continue;
      await new Promise<void>((resolve) => {
        const u = new SpeechSynthesisUtterance(part.trim());
        if (voice) u.voice = voice;
        u.lang = voice?.lang ?? "en-GB";
        u.rate = 0.9;
        u.pitch = 1.02;
        u.onend = () => resolve();
        u.onerror = () => resolve();
        stop = () => {
          stopped = true;
          speechSynthesis.cancel();
          resolve();
        };
        speechSynthesis.speak(u);
      });
    }
  })();
  return { done, stop: () => stop() };
}
