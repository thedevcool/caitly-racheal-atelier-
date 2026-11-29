"use client";

import { usePathname, useRouter } from "next/navigation";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { GUIDE } from "@/lib/guide";
import { endTour, readTour, stopTour, TOUR, writeTour, type TourState } from "@/lib/tour";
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
 * tapping what Umi points to (a menu item, a piece, the bulb) carries the tour
 * on by itself. Umi can be minimised to a small bubble, so a phone screen
 * stays free. Esc closes, ← → step through.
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
  const expecting = useRef<string | null>(null); // a page she's tapping her way to
  const card = useRef<HTMLDivElement>(null);
  // The full tour, or a guidebook entry's short "Show me how" walkthrough
  const steps = useMemo(() => (state.t ? GUIDE.find((g) => g.id === state.t)?.how : TOUR) ?? [], [state.t]);
  const step = steps[state.i];
  const ready = readyAt === state.i;

  const go = useCallback(
    (i: number, via?: string) => {
      setState((s) => {
        dir.current = i >= s.i ? 1 : -1;
        if (i < 0) return s;
        if (i >= steps.length) {
          if (s.t) stopTour();
          else endTour();
          queueMicrotask(onEnd);
          return s;
        }
        const next = via ? { ...s, i, paths: { ...s.paths, [i]: via } } : { ...s, i };
        writeTour(next);
        return next;
      });
    },
    [onEnd, steps.length],
  );
  const close = useCallback(() => {
    if (state.t) stopTour();
    else endTour();
    onEnd();
  }, [onEnd, state.t]);
  const setMin = (min: boolean) =>
    setState((s) => {
      const next = { ...s, min };
      writeTour(next);
      return next;
    });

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
      const page = want.split(/[?#]/)[0]; // a link like /admin/work/123#media is that page
      // If she wanders off to another page mid-step, let her: don't drag her back
      const wandered = page !== path && arrived.current === state.i;
      if (page !== path && expecting.current === page) return; // her tap is taking her there
      expecting.current = null;
      if (page !== path && !wandered) {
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

  // Tapping what Umi points to carries the tour on: a link to the next step's
  // page (a menu item, a piece), or the step's own `tap` target (the bulb)
  useEffect(() => {
    const onClick = (e: MouseEvent) => {
      const t = e.target instanceof Element ? e.target : null;
      if (!t || t.closest(".st-card, .st-mini, .sg")) return;
      const next = steps[state.i + 1];
      const a = t.closest<HTMLAnchorElement>("a[href]");
      const url = a ? new URL(a.href, location.href) : null;
      const local =
        url && url.origin === location.origin && a?.target !== "_blank" ? url.pathname : undefined;
      const tapped = !!step?.tap && !!t.closest(step.tap);
      const leads = !!local && !!next && (next.path === local || (!!next.via && a!.matches(next.via)));
      if (!tapped && !leads) return;
      if (!next) return close(); // the last step: let the tap do its thing (the bulb opens the guide)
      if (local && local !== location.pathname) expecting.current = local;
      go(state.i + 1, local);
    };
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, [state.i, step, steps, go, close]);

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
    if (ready && !state.min)
      card.current?.querySelector<HTMLButtonElement>("[data-next]")?.focus({ preventScroll: true });
  }, [ready, state.i, state.min]);

  if (!step) return null;
  const last = state.i === steps.length - 1;
  const count = `${state.i + 1} of ${steps.length}`;

  // Minimised: just Umi in a small bubble, out of the way; tap to bring the card back
  if (state.min)
    return (
      <div className="st is-min" data-ready={ready || undefined}>
        <button
          type="button"
          className="st-mini"
          onClick={() => setMin(false)}
          aria-label={`Show Umi’s tour, step ${count}: ${step.title}`}
        >
          <Umi key={state.i} size={40} talking={false} className="is-hop" />
          <span className="st-mini-count" aria-hidden="true">
            {state.i + 1}/{steps.length}
          </span>
        </button>
      </div>
    );

  // A hint when the next step is a menu item she can simply tap
  const next = steps[state.i + 1];
  const navName =
    ready && next?.path?.startsWith("/admin/")
      ? document.querySelector(`.a-nav a[href="${next.path}"]`)?.firstChild?.textContent?.trim()
      : undefined;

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
          <i style={{ width: `${((state.i + 1) / steps.length) * 100}%` }} />
        </div>
        <div className="st-head">
          <p className="st-count">{count}</p>
          <button
            type="button"
            className="st-min"
            onClick={() => setMin(true)}
            aria-label="Minimise the tour"
          >
            <span aria-hidden="true" />
          </button>
        </div>
        <div key={state.i} className="st-copy" aria-live="polite">
          <h2 id="tour-title">{step.title}</h2>
          <p id="tour-text">{step.text}</p>
          {navName && !/\bTap\b/.test(step.text) && (
            <p className="st-hint">Tap {navName} in the menu to carry on, or Next.</p>
          )}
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
