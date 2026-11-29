"use client";

import { useEffect, useState } from "react";

export const SITE_CHANGED = "umi-site-changed";

/**
 * A live snap of her site, right in the chat: the real page, as a phone shows
 * it, at the part Umi changed. It reloads after every Apply or Undo, so it's
 * always what visitors see now. Tap it to open the page.
 */
export function Snap({ path }: { path: string }) {
  const [v, setV] = useState(() => Date.now());
  useEffect(() => {
    const again = () => setV(Date.now());
    addEventListener(SITE_CHANGED, again);
    return () => removeEventListener(SITE_CHANGED, again);
  }, []);
  const [page, hash] = path.split("#");
  const src = `${page}${page.includes("?") ? "&" : "?"}snap=${v}${hash ? `#${hash}` : ""}`;
  return (
    <figure className="sg-snap">
      <a
        href={path}
        target="_blank"
        rel="noopener"
        className="sg-snap-frame"
        aria-label="Open this page of your site"
      >
        <iframe
          key={v}
          src={src}
          title="A snap of your site"
          loading="lazy"
          tabIndex={-1}
          aria-hidden="true"
        />
      </a>
      <figcaption>
        <a href={path} target="_blank" rel="noopener">
          Open it ↗
        </a>
        <span>Perfect, or needs a tweak? Just tell me.</span>
      </figcaption>
    </figure>
  );
}
