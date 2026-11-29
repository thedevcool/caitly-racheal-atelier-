"use client";

import { useEffect, useState } from "react";

/** Chrome's install prompt, kept from the moment the page loads (it fires once) */
type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };
let deferred: InstallPrompt | null = null;
if (typeof window !== "undefined")
  addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPrompt;
    dispatchEvent(new Event("umi-installable"));
  });

const standalone = () =>
  matchMedia("(display-mode: standalone)").matches ||
  (navigator as Navigator & { standalone?: boolean }).standalone === true;

type Kind = "installed" | "android" | "ios" | "other";

function detect(): Kind {
  if (standalone()) return "installed";
  const ua = navigator.userAgent;
  // iPadOS reports itself as a Mac with touch
  if (/iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1)) return "ios";
  if (/Android/.test(ua) || deferred) return "android";
  return "other";
}

/**
 * "Get the Umi app": on Android (and desktop Chrome/Edge) the real install
 * prompt; on iPhone and iPad, Apple has no install button for web apps, so the
 * steps (Share → Add to Home Screen). Hidden once Umi is installed.
 */
export function InstallUmi({ compact = false }: { compact?: boolean }) {
  const [kind, setKind] = useState<Kind | null>(null);
  const [ready, setReady] = useState(false);
  const [steps, setSteps] = useState(false);

  useEffect(() => {
    setKind(detect());
    setReady(!!deferred);
    const on = () => {
      setReady(true);
      setKind(detect());
    };
    const installed = () => setKind("installed");
    addEventListener("umi-installable", on);
    addEventListener("appinstalled", installed);
    return () => {
      removeEventListener("umi-installable", on);
      removeEventListener("appinstalled", installed);
    };
  }, []);

  if (!kind || kind === "installed") return null;

  const install = async () => {
    if (!deferred) return setSteps(true);
    await deferred.prompt();
    const choice = await deferred.userChoice.catch(() => null);
    if (choice?.outcome === "accepted") setKind("installed");
    deferred = null;
    setReady(false);
  };

  return (
    <div className={`ua-install${compact ? " is-compact" : ""}`}>
      {kind === "ios" ? (
        <>
          <button
            type="button"
            className="a-btn ua-install-btn"
            onClick={() => setSteps((s) => !s)}
            aria-expanded={steps}
          >
            ✦ Get the Umi app
          </button>
          {steps && (
            <ol className="ua-steps">
              <li>
                Tap <b>Share</b> <span aria-hidden="true">(the square with an arrow ↑)</span> at the bottom of
                Safari.
              </li>
              <li>
                Scroll down and tap <b>Add to Home Screen</b>.
              </li>
              <li>
                Tap <b>Add</b>. Umi is now on your Home Screen, like any app.
              </li>
            </ol>
          )}
        </>
      ) : (
        <>
          <button type="button" className="a-btn ua-install-btn" onClick={install}>
            ✦ {ready ? "Install the Umi app" : "Get the Umi app"}
          </button>
          {steps && (
            <p className="a-hint ua-steps">
              {kind === "android"
                ? "Open this page in Chrome, tap the ⋮ menu, then Install app (or Add to Home screen)."
                : "Open this page in Chrome or Edge on your phone or computer, then choose Install from the menu."}
            </p>
          )}
        </>
      )}
    </div>
  );
}
