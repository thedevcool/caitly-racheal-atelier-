"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { Umi } from "@/components/tour/Umi";
import { useEffect, useRef, useState } from "react";
import { readTour, startTour, tourDone, TOUR_EVENT } from "@/lib/tour";

const GuideChat = dynamic(() => import("@/components/tour/GuideChat"), { ssr: false });

/**
 * The bulb in the admin header. The first time Caitly signs in on a device,
 * Umi's tour starts by itself; until she has finished (or skipped) it, the
 * bulb glows. Tapping the bulb opens the guide chat, which can replay the tour.
 */
export function AdminHelp() {
  const [open, setOpen] = useState(false);
  // a request from a "Write with Umi" button; the key makes each one a fresh chat
  const [ask, setAsk] = useState<{ text: string; key: number } | null>(null);
  const [fresh, setFresh] = useState(false);
  // Opened from the installed Umi app: offer a way back to the chat
  const [inApp, setInApp] = useState(false);
  useEffect(() => {
    setInApp(
      matchMedia("(display-mode: standalone)").matches ||
        (navigator as Navigator & { standalone?: boolean }).standalone === true,
    );
  }, []);
  const bulb = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const sync = () => setFresh(!tourDone());
    sync();
    if (!tourDone() && !readTour()) startTour();
    addEventListener(TOUR_EVENT, sync);
    const onAsk = (e: Event) => {
      const text = (e as CustomEvent<string>).detail;
      if (typeof text !== "string" || !text) return;
      setAsk({ text, key: Date.now() });
      setOpen(true);
    };
    addEventListener("umi-ask", onAsk);
    return () => {
      removeEventListener(TOUR_EVENT, sync);
      removeEventListener("umi-ask", onAsk);
    };
  }, []);

  return (
    <>
      {inApp && (
        <Link href="/admin/chat" className="a-back-umi" aria-label="Back to Umi">
          <Umi size={26} />
          <span aria-hidden="true">Umi</span>
        </Link>
      )}
      <button
        ref={bulb}
        type="button"
        className={`a-bulb${fresh ? " is-fresh" : ""}`}
        aria-label="Open your guide"
        aria-expanded={open}
        aria-haspopup="dialog"
        data-tour-bulb
        onClick={() => {
          setAsk(null);
          setOpen((o) => !o);
        }}
      >
        <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
          <path
            className="a-bulb-glass"
            d="M12 2.8a6.6 6.6 0 0 0-3.9 11.9c.7.5 1.1 1.3 1.1 2.1v.5h5.6v-.5c0-.8.4-1.6 1.1-2.1A6.6 6.6 0 0 0 12 2.8Z"
          />
          <path className="a-bulb-filament" d="M10.3 12.2 12 10.4l1.7 1.8M12 10.4v6.6" />
          <path className="a-bulb-base" d="M9.6 19.4h4.8M10.4 21.4h3.2" />
        </svg>
      </button>
      {open && (
        <GuideChat
          key={ask?.key ?? 0}
          initial={ask?.text}
          onClose={() => {
            setOpen(false);
            setAsk(null);
            bulb.current?.focus();
          }}
          onTour={(guideId) => {
            setOpen(false);
            startTour(guideId);
          }}
        />
      )}
    </>
  );
}
