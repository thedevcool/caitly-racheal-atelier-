"use client";

import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { readTour, TOUR_EVENT } from "@/lib/tour";

const Tour = dynamic(() => import("./Tour"), { ssr: false });

/**
 * Mounts Umi's tour only while the owner is taking it (started from the
 * admin; the state lives in this tab's sessionStorage). Visitors never load
 * any of it: the tour's code and styles are fetched only when it runs.
 */
export function TourGate() {
  const path = usePathname();
  // null: no tour; otherwise the start stamp, so starting a new one remounts it fresh
  const [on, setOn] = useState<number | null>(null);
  useEffect(() => {
    const check = () => {
      const t = readTour();
      // never inside a snap of the site (a frame in Umi's chat)
      setOn(t && !path.startsWith("/admin/login") && self === top ? (t.s ?? 0) : null);
    };
    check();
    addEventListener(TOUR_EVENT, check);
    return () => removeEventListener(TOUR_EVENT, check);
  }, [path]);
  return on === null ? null : <Tour key={on} onEnd={() => setOn(null)} />;
}
