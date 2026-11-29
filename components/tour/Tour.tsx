"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { endTour, readTour, TOUR, writeTour, type TourState } from "@/lib/tour";
import { Umi } from "./Umi";
import "./tour.css";

type Rect = { x: number; y: number; w: number; h: number };
const PAD = 8;
const SUMI = 52;

const find = (sels?: string[]) => {
  for (const s of sels ?? []) {
    try {
      const el = document.querySelector<HTMLElement>(s);
      if (el && el.getClientRects().length) return el;
    } catch {} // a selector the browser doesn't support
  }
  return null;
};
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Umi's walkthrough (steps in lib/tour.ts). A soft spotlight follows the
 * element being explained, Umi hops beside it and looks at it, and a card
 * says what it is. Nothing is blocked: the page stays usable underneath, and
 * the card is the only thing that takes taps. Esc closes, ← → step through.
 */
export default function Tour({ onEnd }: { onEnd: () => void }) {
  const router = useRouter();
  const path = usePathname();
  const [state, setState] = useState<TourState>(() => readTour() ?? { i: 0, paths: {} });
  const [rect, setRect] = useState<Rect | null>(null);
  const [perch, setPerch] = useState<{ x: number; y: number } | null>(null); // the card's top edge
  // The step that is framed and ready. Tied to the step index, so "ready" can
  // never be left over from the previous step while the next one loads.
  const [readyAt, setReadyAt] = useState(-1);
  const [hop, setHop] = useState(0);
  const target = useRef<HTMLElement | null>(null);
  const dir = useRef(1);
  const arrived = useRef(-1); // the step whose page we've reached
  const card = useRef<HTMLDivElement>(null);
  const step = TOUR[state.i];
  const ready = readyAt === state.i;

  const go = useCallback(
    (i: number) => {
      setState((s) => {
        dir.current = i >= s.i ? 1 : -1;
        if (i < 0) return s;
        if (i >= TOUR.length) {
          endTour();
          queueMicrotask(onEnd);
          return s;
        }
        const next = { ...s, i };
        writeTour(next);
        return next;
      });
    },
    [onEnd],
  );
  const close = useCallback(() => {
    endTour();
    onEnd();
  }, [onEnd]);

  // Enter a step: go to its page, wait for it, find and frame the target
  useEffect(() => {
    if (!step) return;
    let stop = false;
    target.current = null;
    (async () => {
      // Where should this step be? Its own path, a link it follows, the path
      // recorded when it was first shown (going back), or right here.
      let want: string | undefined = state.paths[state.i] ?? step.path;
      if (!want && step.via) {
        const a = find([step.via]) as HTMLAnchorElement | null;
        want = a?.getAttribute("href") ?? undefined;
        if (!want) return void go(state.i + dir.current); // nothing to open: move on
      }
      want ??= path;
      // If she wanders off to another page mid-step, let her: don't drag her back
      const wandered = want !== path && arrived.current === state.i;
      if (want !== path && !wandered) {
        writeTour({ ...state, paths: { ...state.paths, [state.i]: want } });
        router.push(want);
        return; // this effect runs again on the new page
      }
      if (!wandered) {
        arrived.current = state.i;
        if (!state.paths[state.i]) writeTour({ ...state, paths: { ...state.paths, [state.i]: want } });
      }

      // Let a public page finish building itself before pointing at things
      for (let t = 0; t < 120 && document.documentElement.classList.contains("assembling"); t++) {
        if (step.id === "site") break; // the first public step talks over it
        await sleep(100);
      }
      let el: HTMLElement | null = null;
      for (let t = 0; t < (wandered ? 1 : 40) && step.target && !(el = find(step.target)); t++)
        await sleep(100);
      if (stop) return;
      if (step.target && !el && step.optional && !wandered) return void go(state.i + dir.current);
      target.current = el;
      if (el) {
        const r = el.getBoundingClientRect();
        const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
        el.scrollIntoView({
          behavior: reduce ? "auto" : "smooth",
          block: r.height > innerHeight * 0.6 ? "start" : "center",
        });
        await sleep(reduce ? 50 : 650);
      }
      if (stop) return;
      setHop((h) => h + 1);
      setReadyAt(state.i);
    })();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.i, path]);

  // Follow the target as the page scrolls or reflows (one read per frame)
  useLayoutEffect(() => {
    let raf = 0;
    const tick = () => {
      const el = target.current;
      if (el && ready) {
        const r = el.getBoundingClientRect();
        setRect((p) =>
          p &&
          Math.abs(p.x - r.left) < 0.5 &&
          Math.abs(p.y - r.top) < 0.5 &&
          p.w === r.width &&
          p.h === r.height
            ? p
            : { x: r.left, y: r.top, w: r.width, h: r.height },
        );
      } else setRect(null);
      const c = card.current?.getBoundingClientRect();
      if (c) setPerch((p) => (p && p.x === c.left && p.y === c.top ? p : { x: c.left, y: c.top }));
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [ready]);

  // Keyboard: Esc closes, arrows step
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") go(state.i + 1);
      else if (e.key === "ArrowLeft") go(state.i - 1);
    };
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [close, go, state.i]);

  // Focus the card's main button when a step is ready (keyboard and screen readers)
  useEffect(() => {
    if (ready) card.current?.querySelector<HTMLButtonElement>("[data-next]")?.focus({ preventScroll: true });
  }, [ready, state.i]);

  if (!step) return null;
  const last = state.i === TOUR.length - 1;

  // Where Umi sits: beside the spotlight's top-right corner, kept on screen;
  // with nothing to point at, perched on top of the card.
  const vw = typeof window === "undefined" ? 390 : innerWidth;
  const vh = typeof window === "undefined" ? 844 : innerHeight;
  const low = rect ? rect.y + rect.h / 2 > vh * 0.55 : false; // card goes on the other side
  let sx = perch ? perch.x + 18 : vw / 2 - SUMI / 2;
  let sy = perch ? perch.y - SUMI + 4 : vh * 0.42;
  if (rect) {
    sx = Math.min(vw - SUMI - 10, Math.max(10, rect.x + rect.w - SUMI * 0.6));
    sy = rect.y - SUMI - 6;
    if (sy < 10) sy = Math.min(vh - SUMI - 10, rect.y + rect.h + 6);
  }
  const look = rect
    ? {
        x: Math.max(-2, Math.min(2, (rect.x + rect.w / 2 - (sx + SUMI / 2)) / 60)),
        y: Math.max(-2, Math.min(2, (rect.y + rect.h / 2 - (sy + SUMI / 2)) / 60)),
      }
    : { x: 0, y: 0 };

  return (
    <div className="st" data-ready={ready || undefined}>
      <div className={`st-dim${rect ? "" : " is-full"}`} aria-hidden="true" />
      {rect && (
        <div
          className="st-spot"
          aria-hidden="true"
          style={{
            transform: `translate(${rect.x - PAD}px, ${rect.y - PAD}px)`,
            width: rect.w + PAD * 2,
            height: rect.h + PAD * 2,
          }}
        />
      )}
      <div className="st-umi" style={{ transform: `translate(${sx}px, ${sy}px)` }}>
        <Umi key={hop} size={SUMI} talking={ready} look={look} className="is-hop" />
      </div>
      <div
        ref={card}
        className={`st-card${low ? " is-top" : ""}`}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        aria-describedby="tour-text"
      >
        <div className="st-progress" aria-hidden="true">
          <i style={{ width: `${((state.i + 1) / TOUR.length) * 100}%` }} />
        </div>
        <p className="st-count">
          {state.i + 1} of {TOUR.length}
        </p>
        <div key={state.i} className="st-copy" aria-live="polite">
          <h2 id="tour-title">{step.title}</h2>
          <p id="tour-text">{step.text}</p>
        </div>
        <div className="st-actions">
          <button type="button" className="st-skip" onClick={close}>
            {last ? "Close" : "Skip tour"}
          </button>
          {state.i > 0 && (
            <button type="button" className="st-back" onClick={() => go(state.i - 1)}>
              Back
            </button>
          )}
          <button
            type="button"
            className="st-next"
            data-next
            onClick={() => (last ? close() : go(state.i + 1))}
          >
            {state.i === 0 ? "Let’s go" : last ? "Done" : "Next"}
          </button>
        </div>
      </div>
    </div>
  );
}
