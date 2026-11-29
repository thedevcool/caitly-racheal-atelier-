"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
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
import { UmiSplash } from "./UmiSplash";

const GuideChat = dynamic(() => import("@/components/tour/GuideChat"), { ssr: false });

export const CAITLYGEN_URL = "https://caitlygen.getojaa.com";

const when = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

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
  const [drawer, setDrawer] = useState(false);
  const [tools, setTools] = useState(false);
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

  // Keep the app on her phone (public/umi-sw.js), and bring the chat list up
  // to date (the screen may have opened from the phone's saved copy)
  useEffect(() => {
    if ("serviceWorker" in navigator)
      navigator.serviceWorker.register("/umi-sw.js", { scope: "/admin/" }).catch(() => {});
    if (navigator.onLine) void refresh();
  }, []);

  return (
    <div className="ua">
      <UmiSplash />
      <UmiIntro delay={2800} />
      <header className="ua-top">
        <button
          type="button"
          className="ua-icon"
          aria-label="Your chats"
          aria-expanded={drawer}
          onClick={() => setDrawer((d) => !d)}
        >
          <span className="ua-burger" aria-hidden="true" />
        </button>
        <div className="ua-title">
          <Umi size={30} />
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
            Tools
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
          <Link className="ua-new" href="/admin/chat" onClick={() => setDrawer(false)}>
            + New chat
          </Link>
          <button
            type="button"
            className="ua-icon"
            aria-label="Close your chats"
            onClick={() => setDrawer(false)}
          >
            ×
          </button>
        </div>
        <InstallUmi />
        <nav aria-label="Your chats">
          {chats.length === 0 ? (
            <p className="a-hint ua-empty">Your chats will be here, so you can come back to them.</p>
          ) : (
            <ul className="ua-chats">
              {chats.map((c) => (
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
          )}
        </nav>
      </div>
      {drawer && !wide && <div className="ua-scrim" onClick={() => setDrawer(false)} aria-hidden="true" />}

      <main className="ua-main">
        <GuideChat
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
