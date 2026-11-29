"use client";

import { useEffect, useState } from "react";
import { Umi } from "@/components/tour/Umi";

export const TAGLINE = "Made for you personally, Oméa…";

/**
 * The Umi app's opening: Umi floats in among a few sparkles, with the tagline,
 * then the screen lifts away. Once each time the app is opened (not when she
 * moves between chats). Tap to skip; calm under reduced motion.
 */
export function UmiSplash() {
  const [state, setState] = useState<"show" | "leaving" | "gone">("gone");

  useEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem("umi-opened") === "1";
      sessionStorage.setItem("umi-opened", "1");
    } catch {}
    if (seen) return;
    setState("show");
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const t1 = setTimeout(() => setState("leaving"), calm ? 900 : 2100);
    const t2 = setTimeout(() => setState("gone"), calm ? 1100 : 2700);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, []);

  if (state === "gone") return null;
  return (
    <div
      className={`us${state === "leaving" ? " is-leaving" : ""}`}
      role="status"
      aria-label={`Umi. ${TAGLINE}`}
      onClick={() => setState("gone")}
    >
      <div className="us-stage" aria-hidden="true">
        <i className="us-spark s1" />
        <i className="us-spark s2" />
        <i className="us-spark s3" />
        <i className="us-spark s4" />
        <i className="us-spark s5" />
        <span className="us-umi">
          <Umi size={112} />
        </span>
      </div>
      <p className="us-name" aria-hidden="true">
        Umi <span lang="ko">우미</span>
      </p>
      <p className="us-tag" aria-hidden="true">
        {TAGLINE}
      </p>
    </div>
  );
}

/** While a chat loads: Umi floats and thinks */
export function UmiLoading({ label = "Umi is getting ready…" }: { label?: string }) {
  return (
    <div className="us is-loading" role="status" aria-label={label}>
      <div className="us-stage" aria-hidden="true">
        <i className="us-spark s1" />
        <i className="us-spark s3" />
        <i className="us-spark s5" />
        <span className="us-umi">
          <Umi size={84} talking />
        </span>
      </div>
      <p className="us-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </p>
    </div>
  );
}
