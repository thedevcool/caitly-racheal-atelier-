"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { umiPushKey, umiPushSubscribe, umiPushUnsubscribe } from "@/app/admin/actions/umi";
import {
  deleteUmiChat,
  listUmiChats,
  type ChatSummary,
  type SavedMessage,
} from "@/app/admin/actions/umiChats";
import { startTour } from "@/lib/tour";
import { Umi } from "@/components/tour/Umi";
import { InstallUmi } from "./InstallUmi";
import { replayIntro, UmiIntro } from "./UmiIntro";
import { Birthday, replayBirthday } from "./Birthday";
import { isBirthday } from "@/lib/umiBirthday";
import { UmiLoading, UmiSplash } from "./UmiSplash";

// while the chat's code loads: Umi, getting ready (never an empty screen)
const GuideChat = dynamic(() => import("@/components/tour/GuideChat"), {
  ssr: false,
  loading: () => <UmiLoading label="Umi is getting ready…" />,
});

export const CAITLYGEN_URL = "https://caitlygen.getojaa.com";

const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

/** A push key (base64url) as bytes: every browser accepts this form */
function bytes(b64: string) {
  const s = atob((b64 + "=".repeat((4 - (b64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(s, (c) => c.charCodeAt(0));
}

/** Her chats under Today, Yesterday, This week and Earlier, like the big chat apps */
function groups(chats: ChatSummary[]): [string, ChatSummary[]][] {
  const day = 86_400_000;
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const t = start.getTime();
  const out = new Map<string, ChatSummary[]>();
  for (const c of chats) {
    const at = new Date(c.updatedAt).getTime();
    const label =
      at >= t ? "Today" : at >= t - day ? "Yesterday" : at >= t - 6 * day ? "This week" : "Earlier";
    out.set(label, [...(out.get(label) ?? []), c]);
  }
  return [...out];
}

/**
 * The Umi app's frame: her chats (☰), Umi, and Tools: My Portfolio (the admin,
 * in this same app window) and CaitlyGen (her AI UGC studio: opens its app
 * when installed, or the browser).
 */
export function UmiApp({
  chats: initialChats,
  chat,
  start,
}: {
  chats: ChatSummary[];
  chat: { id: string; title: string; messages: SavedMessage[] } | null;
  /** a message to send as it opens (CaitlyGen's "Send to Umi") */
  start?: string;
}) {
  const [chats, setChats] = useState(initialChats);
  const [current, setCurrent] = useState<string | null>(chat?.id ?? null);
  // bumped by New chat: a fresh conversation even when the page itself stays the same
  const [round, setRound] = useState(0);
  const [drawer, setDrawer] = useState(false);
  const [tools, setTools] = useState(false);
  const [birthday, setBirthday] = useState(false); // her phone's date, so read after loading
  useEffect(() => setBirthday(isBirthday()), []);
  // Day or Night: follows her phone unless she chooses (kept on this device)
  const [look, setLook] = useState<"auto" | "night" | "day">("auto");
  useEffect(() => {
    try {
      const saved = localStorage.getItem("umi-look");
      if (saved === "night" || saved === "day") setLook(saved);
    } catch {}
  }, []);
  // Notifications: "Umi replied" when she isn't looking at the app
  const [alerts, setAlerts] = useState<"unsupported" | "off" | "on" | "blocked" | "working">("off");
  useEffect(() => {
    if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window))
      return setAlerts("unsupported");
    if (Notification.permission === "denied") return setAlerts("blocked");
    navigator.serviceWorker.ready
      .then((r) => r.pushManager.getSubscription())
      .then((sub) => setAlerts(sub ? "on" : "off"))
      .catch(() => {});
  }, []);
  const toggleAlerts = async () => {
    if (alerts === "unsupported" || alerts === "blocked" || alerts === "working") return;
    const was = alerts;
    setAlerts("working");
    try {
      const reg = await navigator.serviceWorker.register("/umi-sw.js", { scope: "/admin/" });
      await navigator.serviceWorker.ready;
      const current = await reg.pushManager.getSubscription();
      if (was === "on") {
        if (current) {
          await umiPushUnsubscribe(current.endpoint);
          await current.unsubscribe();
        }
        return setAlerts("off");
      }
      const permission = await Notification.requestPermission();
      if (permission !== "granted") return setAlerts(permission === "denied" ? "blocked" : "off");
      const key = await umiPushKey();
      const sub =
        current ??
        (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(key) }));
      setAlerts((await umiPushSubscribe(sub.toJSON())) ? "on" : "off");
    } catch {
      setAlerts(was);
    }
  };
  const chooseLook = () => {
    const next = look === "auto" ? "night" : look === "night" ? "day" : "auto";
    setLook(next);
    try {
      if (next === "auto") localStorage.removeItem("umi-look");
      else localStorage.setItem("umi-look", next);
    } catch {}
  };
  // On wide screens the history is always shown beside the chat
  const [wide, setWide] = useState(false);
  useEffect(() => {
    // the same test as app/admin/chat/chat.css: a computer, not a phone or tablet
    const mq = matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine)");
    const on = () => setWide(mq.matches);
    on();
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  const shown = drawer || wide;
  const toolsRef = useRef<HTMLDivElement>(null);

  // Close the Tools menu on an outside tap or Esc
  useEffect(() => {
    if (!tools) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !toolsRef.current?.contains(e.target as Node))
        setTools(false);
    };
    addEventListener("pointerdown", away);
    addEventListener("keydown", away);
    return () => {
      removeEventListener("pointerdown", away);
      removeEventListener("keydown", away);
    };
  }, [tools]);

  const refresh = () =>
    listUmiChats()
      .then(setChats)
      .catch(() => {});

  // The keyboard never covers the message box: the app fits the space above it
  // (Android's "resizes-content" does this too; this covers iPhone and any
  // browser that ignores it), and the newest message stays in view
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => {
      const el = frame.current;
      if (!el) return;
      const list = el.querySelector<HTMLElement>(".sg-list");
      const atEnd = !!list && list.scrollHeight - list.scrollTop - list.clientHeight < 80;
      const h = `${Math.round(vv.height)}px`;
      const top = `${Math.round(vv.offsetTop)}px`;
      if (el.style.getPropertyValue("--app-h") === h && el.style.getPropertyValue("--app-top") === top)
        return;
      el.style.setProperty("--app-h", h);
      el.style.setProperty("--app-top", top);
      if (list && atEnd) requestAnimationFrame(() => (list.scrollTop = list.scrollHeight));
    };
    fit();
    vv.addEventListener("resize", fit);
    vv.addEventListener("scroll", fit);
    return () => {
      vv.removeEventListener("resize", fit);
      vv.removeEventListener("scroll", fit);
    };
  }, []);

  // Keep the app on her phone (public/umi-sw.js), and bring the chat list up
  // to date (the screen may have opened from the phone's saved copy)
  useEffect(() => {
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/umi-sw.js", { scope: "/admin/" }).catch(() => {});
    if (navigator.onLine) void refresh();
  }, []);

  return (
    <div className="ua" ref={frame} data-look={look === "auto" ? undefined : look}>
      <UmiSplash />
      <UmiIntro delay={2800} />
      <Birthday delay={2900} />
      <header className="ua-top">
        <button
          type="button"
          className="ua-icon"
          aria-label="Your chats"
          aria-expanded={drawer}
          onClick={() => setDrawer((d) => !d)}
        >
          <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
            <path d="M4 8h16M4 16h10" />
          </svg>
        </button>
        <div className="ua-title">
          <Umi size={30} still />
          <div>
            <h1>Umi</h1>
            <p>{chat?.title ?? "Your personal AI"}</p>
          </div>
        </div>
        <div className="ua-tools" ref={toolsRef}>
          <button
            type="button"
            className="ua-tools-btn"
            aria-haspopup="menu"
            aria-expanded={tools}
            onClick={() => setTools((t) => !t)}
          >
            <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
              <rect x="4" y="4" width="6.5" height="6.5" rx="2" />
              <rect x="13.5" y="4" width="6.5" height="6.5" rx="2" />
              <rect x="4" y="13.5" width="6.5" height="6.5" rx="2" />
              <path d="M16.75 13.5v6.5M13.5 16.75H20" />
            </svg>
            <span>Tools</span>
          </button>
          {tools && (
            <div className="ua-menu" role="menu">
              <Link role="menuitem" href="/admin" className="ua-item" onClick={() => setTools(false)}>
                <b>My Portfolio</b>
                <span>Your website and its admin</span>
              </Link>
              <a
                role="menuitem"
                href={CAITLYGEN_URL}
                target="_blank"
                rel="noopener"
                className="ua-item"
                onClick={() => setTools(false)}
              >
                <b>CaitlyGen ↗</b>
                <span>Your AI UGC studio</span>
              </a>
              <button
                type="button"
                role="menuitem"
                className="ua-item"
                onClick={() => void toggleAlerts()}
                disabled={alerts === "working"}
              >
                <b>
                  Notifications:{" "}
                  {alerts === "on"
                    ? "On"
                    : alerts === "working"
                      ? "…"
                      : alerts === "blocked"
                        ? "Blocked"
                        : alerts === "unsupported"
                          ? "Not available here"
                          : "Off"}
                </b>
                <span>
                  {alerts === "on"
                    ? "I’ll tell you when I reply while you’re away. Tap to turn off"
                    : alerts === "blocked"
                      ? "Allow notifications for this site in your phone’s settings"
                      : alerts === "unsupported"
                        ? "On iPhone, add Umi to your Home Screen first, then open it from there"
                        : "Get told when I reply while you’re away"}
                </span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="ua-item"
                onClick={() => {
                  setTools(false);
                  dispatchEvent(new Event("umi-check"));
                }}
              >
                <b>Check Umi’s helpers</b>
                <span>See which services are working, and why one isn’t</span>
              </button>
              {birthday && (
                <button
                  type="button"
                  role="menuitem"
                  className="ua-item"
                  onClick={() => {
                    setTools(false);
                    replayBirthday();
                  }}
                >
                  <b>🎂 Birthday surprise</b>
                  <span>Blow out your candle again</span>
                </button>
              )}
              <button type="button" role="menuitem" className="ua-item" onClick={chooseLook}>
                <b>Appearance: {look === "auto" ? "Match my phone" : look === "night" ? "Night" : "Day"}</b>
                <span>Tap to switch between Match my phone, Night and Day</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="ua-item"
                onClick={() => {
                  setTools(false);
                  replayIntro();
                }}
              >
                <b>Watch the intro</b>
                <span>Meet Umi again</span>
              </button>
              <button
                type="button"
                role="menuitem"
                className="ua-item"
                onClick={() => {
                  setTools(false);
                  startTour();
                }}
              >
                <b>Tour of your portfolio</b>
                <span>Umi shows you around again</span>
              </button>
            </div>
          )}
        </div>
      </header>

      {/* Chat history */}
      <div className={`ua-drawer${drawer ? " is-open" : ""}`} aria-hidden={!shown} inert={!shown}>
        <div className="ua-drawer-top">
          <p className="ua-brand">
            <Umi size={26} still />
            <span>
              Umi <span lang="ko">우미</span>
            </span>
          </p>
          <button
            type="button"
            className="ua-icon"
            aria-label="Close your chats"
            onClick={() => setDrawer(false)}
          >
            ×
          </button>
        </div>
        <Link
          className="ua-new"
          href="/admin/chat"
          onClick={() => {
            setDrawer(false);
            // a chat she just started kept the "new chat" page: start afresh by hand
            setCurrent(null);
            setRound((r) => r + 1);
          }}
        >
          <svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">
            <path d="M12 5v14M5 12h14" />
          </svg>
          New chat
        </Link>
        <nav aria-label="Your chats">
          {chats.length === 0 ? (
            <p className="a-hint ua-empty">Your chats will be here, so you can come back to them.</p>
          ) : (
            groups(chats).map(([label, list]) => (
              <div key={label} className="ua-group">
                <p className="ua-group-label">{label}</p>
                <ul className="ua-chats">
                  {list.map((c) => (
                    <li key={c.id} className={c.id === current ? "is-current" : undefined}>
                      <Link
                        href={`/admin/chat?c=${c.id}`}
                        aria-current={c.id === current ? "page" : undefined}
                        onClick={() => setDrawer(false)}
                      >
                        <span>{c.title}</span>
                        <time dateTime={c.updatedAt}>{when.format(new Date(c.updatedAt))}</time>
                      </Link>
                      <button
                        type="button"
                        className="ua-del"
                        aria-label={`Delete “${c.title}”`}
                        onClick={async () => {
                          if (!confirm(`Delete “${c.title}”? This can’t be undone.`)) return;
                          await deleteUmiChat(c.id);
                          if (c.id === current) location.href = "/admin/chat";
                          else void refresh();
                        }}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </nav>
        <div className="ua-drawer-foot">
          <InstallUmi />
        </div>
      </div>
      {drawer && !wide && <div className="ua-scrim" onClick={() => setDrawer(false)} aria-hidden="true" />}

      <main className="ua-main">
        <GuideChat
          key={round}
          onClose={() => {}}
          onTour={(id) => startTour(id)}
          app={{
            chatId: chat?.id ?? null,
            history: chat?.messages,
            start,
            onChat: (id) => {
              // the first message started a chat: give it an address, and list it
              setCurrent(id);
              try {
                history.replaceState(null, "", `/admin/chat?c=${id}`);
              } catch {}
              void refresh();
            },
          }}
        />
      </main>
    </div>
  );
}
