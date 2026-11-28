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
  const [on, setOn] = useState(false);
  useEffect(() => {
    const check = () => setOn(!!readTour() && !path.startsWith("/admin/login"));
    check();
    addEventListener(TOUR_EVENT, check);
    return () => removeEventListener(TOUR_EVENT, check);
  }, [path]);
  return on ? <Tour onEnd={() => setOn(false)} /> : null;
}
