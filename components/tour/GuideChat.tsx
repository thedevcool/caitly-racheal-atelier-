"use client";

import { todayText } from "@/lib/umiBirthday";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  applyUmiChange,
  askUmiAction,
  forgetUmiAnswer,
  previewUmiChange,
  umiHasAi,
  umiAbilities,
  umiCheckHelpers,
  umiStudioNews,
  type Picture,
  type StudioLink,
} from "@/app/admin/actions/umi";
import type { Source } from "@/lib/umiClaude";
import type { Proposal, UmiChange } from "@/lib/umiChanges";
import { getUmiChat, saveUmiMessages, type SavedMessage } from "@/app/admin/actions/umiChats";
import { answer, CATS, GUIDE, type GuideCat, type GuideEntry } from "@/lib/guide";
import { Umi } from "./Umi";
import { canListen, listen, say as sayAloud, wakeVoice, type Listening } from "@/components/umi/voice";
import { MAX_SHARE, shareFile, type Shared } from "@/components/umi/files";
import { SITE_CHANGED, Snap } from "@/components/umi/Snap";
import "./tour.css";

const VoiceChat = dynamic(() => import("@/components/umi/VoiceChat").then((m) => m.VoiceChat), {
  ssr: false,
});

/** topics: "all" shows the groups; a group id shows that group's questions */
type Msg = {
  id: number;
  from: "umi" | "you";
  text?: string;
  /** a guidebook answer, shown in full */
  entry?: GuideEntry;
  /** an AI answer's matching topic: just its buttons */
  acts?: GuideEntry;
  /** an AI answer Umi has learned (or answered from): "Not right?" forgets it */
  memoryId?: string;
  /** an AI answer (gets the "Not right?" link) */
  ai?: boolean;
  /** changes Umi prepared: each a card with Preview / Apply / Undo */
  proposals?: Proposal[];
  problems?: string[];
  topics?: "all" | GuideCat;
  /** photos and videos she shared (saved to her media) */
  files?: Shared[];
  /** what Umi did in CaitlyGen, with links there */
  studio?: StudioLink[];
  /** pictures Umi made to show her */
  pictures?: Picture[];
  /** pages Claude searched and read for this answer */
  sources?: Source[];
  /** already saved to the chat's history (not saved again) */
  persisted?: boolean;
  /** a question that failed, to try again */
  retry?: { text: string; files?: Shared[] };
  /** a reply that just arrived: its words appear one after another */
  fresh?: boolean;
  /** news from CaitlyGen about one of her videos */
  news?: { videoId: string; kind: string; title: string; url: string };
};

/** A file being shared: uploading, then ready to send */
type Sharing = { key: number; name: string; video: boolean; progress: number; shared?: Shared };

/**
 * Umi's guidebook, as a small chat: pick a group and a question, or type
 * one, and Umi answers from the guidebook in lib/guide.ts (simple matching,
 * all local). Each answer offers "Show me how" (Umi walks her through it on
 * the real screen) and "Take me there". A bottom sheet on phones, a floating
 * card on larger screens. Esc closes.
 */
export default function GuideChat({
  onClose,
  onTour,
  initial,
  app,
}: {
  onClose: () => void;
  /** start the full tour, or a guidebook entry's walkthrough */
  onTour: (guideId?: string) => void;
  /** a request to send straight away (from a "Write with Umi" button) */
  initial?: string;
  /** the Umi app (/chat): full screen, every message saved to this chat's history.
   *  `start`: a message to send as soon as it opens (from CaitlyGen's "Send to Umi") */
  app?: { chatId: string | null; history?: SavedMessage[]; onChat?: (id: string) => void; start?: string };
}) {
  const [msgs, setMsgs] = useState<Msg[]>(() =>
    app?.history?.length
      ? app.history.map((m, i) => fromSaved(m, i))
      : app
        ? [] // the app opens on its welcome screen
        : [
            {
              id: 0,
              from: "umi",
              text: "Hi Caitly! What would you like to do? Pick a topic, or ask me in your own words.",
            },
            { id: 1, from: "umi", topics: "all" },
          ],
  );
  // Saving to the chat history (app only): what's saved so far, one save at a time
  const saved = useRef(msgs.length);
  const chatId = useRef(app?.chatId ?? null);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const inApp = !!app;
  const [typing, setTyping] = useState(false);
  const [ai, setAi] = useState<boolean | null>(null); // can Umi answer free-form (null: still checking)
  const sentInitial = useRef(false);
  const [q, setQ] = useState("");
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement & HTMLTextAreaElement>(null);
  const [speaking, setSpeaking] = useState<{ id: number; stop: () => void } | null>(null);
  const [copied, setCopied] = useState<number | null>(null);
  const n = useRef(msgs.length);
  const opened = useRef(false);
  // Files to send (uploading as soon as she picks them), her voice, and voice chat
  const [sharing, setSharing] = useState<Sharing[]>([]);
  const [picNote, setPicNote] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [voice, setVoice] = useState<{ hear: boolean; speak: boolean; storage: "blob" | "local" } | null>(
    null,
  );
  const uploading = sharing.some((f) => !f.shared);
  const ready = sharing.flatMap((f) => (f.shared ? [f.shared] : []));
  const [dictating, setDictating] = useState<Listening | null>(null);
  const [talking, setTalking] = useState(false);
  const canTalk = inApp && !!voice && canListen(voice.hear);

  // Ready to type straight away on a computer. Never on a phone: focusing the
  // box there pulls the keyboard up when she only wanted to look. Once only:
  // it used to run again whenever the app around it changed (opening the menu
  // or Tools), which brought the keyboard up uninvited.
  useEffect(() => {
    if (matchMedia("(hover: hover) and (pointer: fine)").matches)
      input.current?.focus({ preventScroll: true });
  }, []);
  const closing = useRef(onClose);
  closing.current = onClose;
  useEffect(() => {
    if (inApp) return; // the app has nothing to close
    const key = (e: KeyboardEvent) => e.key === "Escape" && closing.current();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [inApp]);

  // App: save new messages to this chat's history (her first message starts the chat)
  useEffect(() => {
    if (!app || typing) return;
    // her questions and Umi's replies are saved as they happen (askFree, and the server)
    const fresh = msgs.slice(saved.current).filter((m) => !m.persisted);
    saved.current = msgs.length;
    if (!fresh.length) return;
    saved.current = msgs.length;
    saving.current = saving.current.then(async () => {
      const id = await saveUmiMessages(chatId.current, fresh.map(toSaved)).catch(() => null);
      if (id && id !== chatId.current) {
        chatId.current = id;
        app.onChat?.(id);
      }
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [msgs, typing]);

  useEffect(() => {
    umiHasAi()
      .then(setAi)
      .catch(() => setAi(false));
    umiAbilities()
      .then(setVoice)
      .catch(() => setVoice(null));
  }, []);

  // Tools → "Check Umi's helpers": a quick health check, written into the chat
  useEffect(() => {
    if (!inApp) return;
    const check = async () => {
      setTyping(true);
      const list = await umiCheckHelpers().catch(() => null);
      setTyping(false);
      setMsgs((m) => [
        ...m,
        {
          id: n.current++,
          from: "umi",
          text: list
            ? `Here’s how my helpers are doing:\n\n${list
                .map((c) => `${c.ok ? "✓" : c.ok === false ? "✗" : "–"} ${c.name}: ${c.detail}`)
                .join("\n")}`
            : "I couldn’t check my helpers just now. Are you online?",
        },
      ]);
    };
    const run = () => void check();
    addEventListener("umi-check", run);
    return () => removeEventListener("umi-check", run);
  }, [inApp]);

  // App: anything new from CaitlyGen (a video ready, a script to review), and
  // "Send to Umi" from the studio, which opens the app with a message to send
  const startedFrom = useRef(false);
  useEffect(() => {
    if (!inApp || ai === null || startedFrom.current) return;
    startedFrom.current = true;
    if (app?.start && ai) void askFree(app.start, { auto: true });
    umiStudioNews()
      .then(({ news }) => {
        if (!news.length) return;
        setMsgs((m) => [...m, ...news.map((x) => ({ id: n.current++, from: "umi" as const, news: x }))]);
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inApp, ai]);

  // Opened from "Write with Umi": ask straight away, once we know whether the AI is on
  useEffect(() => {
    if (!initial || ai === null || sentInitial.current) return;
    sentInitial.current = true;
    if (ai) void askFree(initial);
    else
      setMsgs((m) => [
        ...m,
        {
          id: n.current++,
          from: "umi",
          text: "I’d love to write that for you, but my AI helpers aren’t switched on yet. Ask your developer to add a free AI key, and I’ll be ready.",
        },
      ]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initial, ai]);

  useEffect(() => {
    // the welcome screen starts at the top; a conversation follows its newest message
    if (!msgs.length && !typing) return;
    const el = list.current;
    if (!el) return;
    // opening a chat jumps straight to its end; new messages glide there
    el.scrollTo({ top: el.scrollHeight, behavior: opened.current ? "smooth" : "auto" });
    opened.current = true;
  }, [msgs, typing]);

  const say = (you: string, ...umi: Omit<Msg, "id" | "from">[]) => {
    setMsgs((m) => [...m, { id: n.current++, from: "you", text: you }]);
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      setMsgs((m) => [...m, ...umi.map((u) => ({ id: n.current++, from: "umi" as const, ...u }))]);
    }, 550);
  };
  const openCat = (c: (typeof CATS)[number]) =>
    say(c.label, { text: `Here’s what I can help with in ${c.label}:` }, { topics: c.id });

  // Free-form questions: Umi's AI when it's on (with the chat so far), else the guidebook.
  // Resolves to what Umi said (for voice chat).
  const askFree = async (
    text: string,
    o: { files?: Shared[]; voice?: boolean; auto?: boolean } = {},
  ): Promise<string | null> => {
    const files = o.files?.length ? o.files : undefined;
    if (!ai && files) {
      setMsgs((m) => [
        ...m,
        { id: n.current++, from: "you", text: text || undefined, files },
        {
          id: n.current++,
          from: "umi",
          text: "I’d love to see it, but my AI helpers aren’t switched on yet. It’s saved in your media, so you can add it in Work for now. Ask your developer to add an AI key, and I’ll be ready.",
        },
      ]);
      return null;
    }
    if (!ai) {
      ask(text, answer(text));
      return null;
    }
    const mine: Msg = {
      id: n.current++,
      from: "you",
      text: text || undefined,
      ...(files ? { files } : {}),
    };
    const history = [...msgs, mine]
      .filter((m) => (m.text || m.files || m.news) && !m.topics)
      .map((m) => ({
        from: m.from,
        // what Umi changed (and whether it's still on), so "tweak it" and "put it back" work
        text:
          (m.text ?? "") +
          changesNote(m.proposals) +
          (m.studio?.length
            ? `\n[CaitlyGen: ${m.studio.map((l) => `${l.did} “${l.title}” (video ${l.videoId})`).join("; ")}]`
            : "") +
          (m.pictures?.length
            ? `\n[Pictures Umi made, saved in her media: ${m.pictures.map((p) => `media "${p.id}" (${p.alt})`).join("; ")}]`
            : "") +
          (m.news ? `[CaitlyGen news: “${m.news.title}” (video ${m.news.videoId}) is ${m.news.kind}]` : ""),
        ...(m.files
          ? {
              images: m.files.map((f) => f.eye || f.thumb).filter(Boolean),
              media: m.files.map((f) => ({ id: f.id, name: f.name, poster: f.poster })),
            }
          : {}),
      }));
    if (!navigator.onLine) {
      setMsgs((m) => [
        ...m,
        mine,
        {
          id: n.current++,
          from: "umi",
          text: "You’re offline right now, so I can’t think with my AI helpers. I’ll be right here when you’re back online. 🌸",
        },
      ]);
      return null;
    }
    setMsgs((m) => [...m, mine]);
    setTyping(true);
    // App: her question is saved first, so Umi can save its reply to the same
    // chat on the server (and notify her) even if she leaves the app meanwhile
    if (app) {
      mine.persisted = true;
      const job = saving.current.then(() =>
        saveUmiMessages(chatId.current, [toSaved(mine)]).catch(() => null),
      );
      saving.current = job;
      const id = await job;
      if (id && id !== chatId.current) {
        chatId.current = id;
        app.onChat?.(id);
      }
    }
    const started = Date.now();
    let lost = false; // the phone lost touch with the server (left the app, network changed)
    const reply = await askUmiAction(history, {
      voice: o.voice,
      auto: o.auto,
      chatId: app ? chatId.current : null,
      today: todayText(),
    }).catch((e: unknown) => {
      // the app opened from the phone's copy of an older version: load the new one
      if (/Server Action/i.test(String(e))) location.reload();
      lost = true;
      return null;
    });
    // Umi carries on on the server and saves its reply to the chat (that's the
    // notification she gets), so wait for that rather than saying it failed
    if (!reply && lost && app && chatId.current) {
      const saved = await savedReply(chatId.current, toSaved(mine).text.slice(0, 20000), started + 330_000);
      if (saved) {
        setTyping(false);
        setMsgs((m) => [...m, { ...fromSaved(saved, n.current++), fresh: true, persisted: true }]);
        return saved.text;
      }
    }
    setTyping(false);
    if (!reply) {
      // Every AI helper failed just now (busy, or it took too long): say so
      // honestly and offer to try again, rather than a guidebook page she didn't ask for
      setMsgs((m) => [
        ...m,
        {
          id: n.current++,
          from: "umi",
          text: "I’m sorry, I couldn’t finish that just now. My helpers may be busy, or it took too long. Shall I try again?",
          retry: { text, files },
          persisted: true, // not kept in her history
        },
      ]);
      return null;
    }
    const acts = reply.topic ? GUIDE.find((g) => g.id === reply.topic) : undefined;
    setMsgs((m) => [
      ...m,
      {
        id: n.current++,
        from: "umi",
        text: reply.text,
        acts: reply.proposals?.length ? undefined : acts,
        ai: true,
        fresh: true,
        memoryId: reply.memoryId,
        proposals: reply.proposals,
        problems: reply.problems,
        studio: reply.studio?.length ? reply.studio : undefined,
        pictures: reply.pictures?.length ? reply.pictures : undefined,
        sources: reply.sources?.length ? reply.sources : undefined,
        persisted: reply.saved === true,
      },
    ]);
    return reply.text;
  };

  // The mic: tap to talk, tap again (or pause) to finish; her words land in the box
  const dictate = () => {
    if (dictating) return dictating.stop();
    if (!voice) return;
    const before = q;
    const l = listen({
      hear: voice.hear,
      auto: true,
      onWords: (w) => setQ(before ? `${before} ${w}` : w),
      onProblem: setPicNote,
    });
    setDictating(l);
    void l.result.then((text) => {
      setDictating(null);
      if (text) setQ(before ? `${before} ${text}` : text);
      if (onComputer()) input.current?.focus();
    });
  };

  // Each file uploads to her media straight away, so it's ready when she sends
  const choose = (list: FileList | null) => {
    if (!list?.length || !voice) return;
    setPicNote(null);
    const room = MAX_SHARE - sharing.length;
    if (list.length > room) setPicNote(`Up to ${MAX_SHARE} at a time: send these, then the rest.`);
    for (const file of Array.from(list).slice(0, Math.max(0, room))) {
      const key = n.current++;
      setSharing((s) => [...s, { key, name: file.name, video: file.type.startsWith("video/"), progress: 0 }]);
      const set = (patch: Partial<Sharing>) =>
        setSharing((s) => s.map((f) => (f.key === key ? { ...f, ...patch } : f)));
      shareFile(file, voice.storage, (p) => set({ progress: p }))
        .then((shared) => set({ shared, progress: 100 }))
        .catch((e: unknown) => {
          setSharing((s) => s.filter((f) => f.key !== key));
          setPicNote(
            e instanceof Error && e.message ? e.message : "That upload didn’t work. Please try again.",
          );
        });
    }
    if (onComputer()) input.current?.focus();
  };

  const ask = (text: string, entry: GuideEntry | null) => {
    setMsgs((m) => [...m, { id: n.current++, from: "you", text }]);
    setTyping(true);
    setTimeout(() => {
      setTyping(false);
      setMsgs((m) => [
        ...m,
        entry
          ? { id: n.current++, from: "umi", entry }
          : {
              id: n.current++,
              from: "umi",
              text: "I don’t know that one yet. Here’s what I can help with:",
            },
        ...(entry ? [] : [{ id: n.current++, from: "umi" as const, topics: "all" as const }]),
      ]);
    }, 650);
  };

  // An answer's ways forward: replay the tour, "Show me how", "Take me there"
  function Acts({ e }: { e: GuideEntry }) {
    return (
      <div className="sg-acts">
        {e.id === "tour" && (
          <button type="button" className="sg-go" onClick={() => onTour()}>
            Replay the tour →
          </button>
        )}
        {e.how && (
          <button type="button" className="sg-go is-how" onClick={() => onTour(e.id)}>
            <span aria-hidden="true">✦</span> Show me how
          </button>
        )}
        {e.link && (
          <Link
            className="sg-go is-there"
            href={e.link.href}
            onClick={onClose}
            aria-label={`Take me there: ${e.link.label}`}
          >
            Take me there →
          </Link>
        )}
      </div>
    );
  }

  const placeholder = dictating
    ? "Listening…"
    : sharing.length
      ? "Ask me about it, or what to do with it…"
      : ai
        ? inApp
          ? "Message Umi"
          : "Ask me anything, or ask me to do it…"
        : "Ask me how to…";

  return (
    <div
      className={app ? "sg is-app" : "sg"}
      role={app ? "region" : "dialog"}
      aria-modal={app ? undefined : "false"}
      aria-labelledby="guide-title"
    >
      {app ? (
        <h2 id="guide-title" className="sr-only">
          Chat with Umi
        </h2>
      ) : (
        <>
          <header className="sg-top">
            <Umi size={38} talking={typing} />
            <div>
              <h2 id="guide-title">Umi</h2>
              <p>Your atelier guide</p>
            </div>
            <button type="button" className="sg-close" aria-label="Close the guide" onClick={onClose}>
              ×
            </button>
          </header>
          <button type="button" className="sg-tour" onClick={() => onTour()}>
            <span aria-hidden="true">▶</span> Replay the tour
          </button>
        </>
      )}
      <div className="sg-list" ref={list} aria-live="polite">
        {inApp && !msgs.some((m) => m.from === "you") && (
          <Welcome
            onPick={(text, pick) => {
              setQ(text);
              if (pick) picker.current?.click();
              requestAnimationFrame(() => {
                const el = input.current;
                if (!el) return;
                el.focus();
                el.setSelectionRange(text.length, text.length);
                grow(el);
              });
            }}
            onGuide={() =>
              setMsgs((m) =>
                m.some((x) => x.topics) ? m : [...m, { id: n.current++, from: "umi", topics: "all" }],
              )
            }
          />
        )}
        {msgs.map((m, i) =>
          m.topics === "all" ? (
            <div key={m.id} className="sg-topics is-cats">
              {CATS.map((c) => (
                <button type="button" key={c.id} onClick={() => openCat(c)}>
                  {c.label}
                </button>
              ))}
            </div>
          ) : m.topics ? (
            <div key={m.id} className="sg-topics">
              {GUIDE.filter((g) => g.cat === m.topics && g.id !== "tour").map((g) => (
                <button type="button" key={g.id} onClick={() => ask(g.q, g)}>
                  {g.q}
                </button>
              ))}
              <button
                type="button"
                className="sg-all"
                onClick={() => say("All topics", { text: "Here’s everything:" }, { topics: "all" })}
              >
                ‹ All topics
              </button>
            </div>
          ) : (
            <div key={m.id} className={`sg-msg from-${m.from}`}>
              {!!m.files?.length && (
                <div className="sg-shared-row">
                  {m.files.map((f) =>
                    f.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        key={f.id}
                        src={f.thumb}
                        alt={f.kind === "VIDEO" ? "The video you shared" : "The picture you shared"}
                        className={`sg-shared${f.kind === "VIDEO" ? " is-video" : ""}`}
                      />
                    ) : (
                      <span key={f.id} className="sg-shared is-file">
                        ▶ {f.name}
                      </span>
                    ),
                  )}
                </div>
              )}
              {inApp && m.from === "umi" && msgs[i - 1]?.from !== "umi" && (
                <p className="sg-sig" aria-hidden="true">
                  <Umi size={22} still />
                  Umi
                </p>
              )}
              {m.text &&
                (m.fresh ? (
                  <Reveal
                    text={m.text}
                    onDone={() =>
                      setMsgs((all) => all.map((x) => (x.id === m.id ? { ...x, fresh: false } : x)))
                    }
                  />
                ) : m.from === "umi" ? (
                  <Rich text={m.text} />
                ) : (
                  <p className="sg-text">{m.text}</p>
                ))}
              {/* the rest (cards, snaps, links) appears once the words have */}
              {!m.fresh && (
                <>
                  {m.pictures?.map((pic) =>
                    pic.was ? (
                      <figure key={pic.id} className="sg-compare">
                        <a href={pic.was} target="_blank" rel="noopener" className="is-before">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={pic.was} alt="Before" />
                          <span>Before</span>
                        </a>
                        <a href={pic.src} target="_blank" rel="noopener" className="is-after">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={pic.src} alt={pic.alt || "Enhanced"} />
                          <span>After</span>
                        </a>
                      </figure>
                    ) : (
                      <a key={pic.id} className="sg-made" href={pic.src} target="_blank" rel="noopener">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={pic.src} alt={pic.alt || "A picture Umi made"} />
                      </a>
                    ),
                  )}
                  {!!m.sources?.length && (
                    <div className="sg-sources" aria-label="Sources">
                      <span className="sg-sources-label">Sources</span>
                      {m.sources.map((src, k) => (
                        <a key={src.url} href={src.url} target="_blank" rel="noopener noreferrer">
                          <b>{k + 1}</b>
                          {src.title}
                        </a>
                      ))}
                    </div>
                  )}
                  {m.retry && (
                    <div className="sg-acts">
                      <button
                        type="button"
                        className="sg-go is-how"
                        onClick={() => {
                          const again = m.retry!;
                          // take back the failed attempt, then ask once more
                          setMsgs((all) => {
                            const at = all.findIndex((x) => x.id === m.id);
                            return all.filter((_, k) => k !== at && k !== at - 1);
                          });
                          void askFree(again.text, { files: again.files, auto: true });
                        }}
                      >
                        Try again
                      </button>
                    </div>
                  )}
                  {m.proposals?.map((p, i) => (
                    <ChangeCard
                      key={i}
                      p={p}
                      n={m.proposals!.length > 1 && !m.proposals!.some((x) => x.done) ? i + 1 : 0}
                      onState={(state, undo) =>
                        setMsgs((all) =>
                          all.map((x) =>
                            x.id === m.id && x.proposals
                              ? {
                                  ...x,
                                  proposals: x.proposals.map((y, j) => (j === i ? { ...y, state, undo } : y)),
                                }
                              : x,
                          ),
                        )
                      }
                    />
                  ))}
                  {snapsOf(m.proposals).map((path) => (
                    <Snap key={path} path={path} />
                  ))}
                  {m.studio?.map((l) => (
                    <a
                      key={`${l.videoId}-${l.did}`}
                      className="sg-studio"
                      href={l.url}
                      target="_blank"
                      rel="noopener"
                    >
                      <span aria-hidden="true">✦</span>
                      <span>
                        <b>
                          {l.did === "draft"
                            ? "Sent to CaitlyGen"
                            : l.did === "updated"
                              ? "Updated in CaitlyGen"
                              : l.did === "added"
                                ? "From CaitlyGen"
                                : "In CaitlyGen"}
                        </b>
                        {l.title}
                      </span>
                      <span className="sg-studio-go">Open ↗</span>
                    </a>
                  ))}
                  {m.news && (
                    <>
                      <p className="sg-text">
                        {m.news.kind === "rendered"
                          ? `✨ Your CaitlyGen video “${m.news.title}” is ready!`
                          : m.news.kind === "script_ready"
                            ? `📝 The script for “${m.news.title}” is ready for you in CaitlyGen.`
                            : `“${m.news.title}” didn’t finish in CaitlyGen. You can try again there.`}
                      </p>
                      <div className="sg-acts">
                        {m.news.kind === "rendered" && ai && (
                          <button
                            type="button"
                            className="sg-go is-how"
                            onClick={() =>
                              void askFree(
                                `Add my CaitlyGen video “${m.news!.title}” (video ${m.news!.videoId}) to my portfolio.`,
                                { auto: true },
                              )
                            }
                          >
                            Add it to my portfolio
                          </button>
                        )}
                        <a className="sg-go is-light" href={m.news.url} target="_blank" rel="noopener">
                          Open in CaitlyGen ↗
                        </a>
                      </div>
                    </>
                  )}
                  {!!m.problems?.length && (
                    <p className="sg-note">I couldn’t prepare everything: {m.problems.join(" ")}</p>
                  )}
                  {m.acts && <Acts e={m.acts} />}
                  {inApp && m.from === "umi" && m.text && !m.news && (
                    <div className="sg-tools-row">
                      <button
                        type="button"
                        className="sg-mini"
                        aria-label={copied === m.id ? "Copied" : "Copy"}
                        onClick={() => {
                          void navigator.clipboard?.writeText(m.text!).then(() => {
                            setCopied(m.id);
                            setTimeout(() => setCopied((c) => (c === m.id ? null : c)), 1600);
                          });
                        }}
                      >
                        {copied === m.id ? (
                          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                            <path d="m5 12.5 4.5 4.5L19 7.5" />
                          </svg>
                        ) : (
                          <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                            <rect x="8.5" y="8.5" width="11" height="11" rx="2.5" />
                            <path d="M15.5 8.5V6.5a2 2 0 0 0-2-2h-7a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h2" />
                          </svg>
                        )}
                      </button>
                      <button
                        type="button"
                        className={`sg-mini${speaking?.id === m.id ? " is-on" : ""}`}
                        aria-label={speaking?.id === m.id ? "Stop reading" : "Read aloud"}
                        onClick={() => {
                          speaking?.stop();
                          if (speaking?.id === m.id) return setSpeaking(null);
                          wakeVoice();
                          const s = sayAloud(m.text!.replace(/[*_#`]/g, ""), !!voice?.speak);
                          setSpeaking({ id: m.id, stop: s.stop });
                          void s.done.then(() => setSpeaking((x) => (x?.id === m.id ? null : x)));
                        }}
                      >
                        <svg viewBox="0 0 24 24" width="16" height="16" aria-hidden="true">
                          <path d="M4.5 9.5v5h3.5l4.5 4v-13l-4.5 4z" />
                          {speaking?.id === m.id ? (
                            <path d="M16 9.5l5 5M21 9.5l-5 5" />
                          ) : (
                            <path d="M16 9a4.2 4.2 0 0 1 0 6M18.6 6.5a7.8 7.8 0 0 1 0 11" />
                          )}
                        </svg>
                      </button>
                    </div>
                  )}
                  {m.ai && (
                    <button
                      type="button"
                      className="sg-wrong"
                      onClick={() => {
                        if (m.memoryId) void forgetUmiAnswer(m.memoryId).catch(() => {});
                        setMsgs((all) => [
                          ...all.map((x) => (x.id === m.id ? { ...x, ai: false } : x)),
                          {
                            id: n.current++,
                            from: "umi",
                            text: "Thank you! I’ve forgotten that answer, so I won’t repeat it. Could you ask me another way, or pick a topic?",
                          },
                          { id: n.current++, from: "umi", topics: "all" },
                        ]);
                      }}
                    >
                      Not right?
                    </button>
                  )}
                  {m.entry && (
                    <>
                      <p className="sg-q">{m.entry.q}</p>
                      <ol>
                        {m.entry.steps.map((s) => (
                          <li key={s}>{s}</li>
                        ))}
                      </ol>
                      <Acts e={m.entry} />
                    </>
                  )}
                </>
              )}
            </div>
          ),
        )}
        {typing && (
          <div className="sg-msg from-umi sg-typing" aria-label="Umi is typing">
            {inApp ? (
              <span className="sg-thinking">
                <Umi size={26} talking />
                <span>Umi is thinking…</span>
              </span>
            ) : (
              <>
                <i />
                <i />
                <i />
              </>
            )}
          </div>
        )}
      </div>
      {(sharing.length > 0 || picNote) && (
        <div className="sg-attach">
          {sharing.map((f) => (
            <span key={f.key} className={`sg-attach-pic${f.shared ? "" : " is-loading"}`}>
              {f.shared?.thumb ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={f.shared.thumb}
                  alt={f.video ? "The video you’re sending" : "The picture you’re sending"}
                />
              ) : (
                <span className="sg-attach-wait" role="status" aria-label={`Uploading ${f.name}`}>
                  {f.shared ? "▶" : `${Math.round(f.progress)}%`}
                </span>
              )}
              {f.shared && (
                <button
                  type="button"
                  aria-label={`Remove ${f.name}`}
                  onClick={() => setSharing((s) => s.filter((x) => x.key !== f.key))}
                >
                  ×
                </button>
              )}
            </span>
          ))}
          {picNote && <p className="sg-note">{picNote}</p>}
        </div>
      )}
      <form
        className={`sg-ask${voice ? " has-tools" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          const text = q.trim();
          if (uploading) return setPicNote("One moment, it’s still uploading…");
          if (!text && !ready.length) return;
          dictating?.cancel();
          setQ("");
          if (input.current) input.current.style.height = "";
          setSharing([]);
          setPicNote(null);
          void askFree(text, { files: ready, auto: true });
        }}
      >
        {voice && (
          <>
            <input
              ref={picker}
              type="file"
              accept="image/*,video/mp4,video/webm,video/quicktime"
              multiple
              hidden
              onChange={(e) => {
                choose(e.target.files);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="sg-tool"
              aria-label="Add a picture"
              onClick={() => picker.current?.click()}
            >
              {inApp ? (
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <path d="M12 5v14M5 12h14" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                  <rect x="3.5" y="5" width="17" height="14" rx="3" />
                  <circle cx="9" cy="10" r="1.8" />
                  <path d="m5 17 4.5-4.5 3 3 2.5-2.5L19 17" />
                </svg>
              )}
            </button>
          </>
        )}
        <label className="sr-only" htmlFor="sg-q">
          Ask Umi
        </label>
        {inApp ? (
          <textarea
            ref={input}
            id="sg-q"
            rows={1}
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              grow(e.target);
            }}
            onKeyDown={(e) => {
              // Enter sends on a computer; on a phone it starts a new line (send with the arrow)
              if (
                e.key === "Enter" &&
                !e.shiftKey &&
                !e.nativeEvent.isComposing &&
                matchMedia("(hover: hover)").matches
              ) {
                e.preventDefault();
                e.currentTarget.form?.requestSubmit();
              }
            }}
            placeholder={placeholder}
            autoComplete="off"
          />
        ) : (
          <input
            ref={input}
            id="sg-q"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={placeholder}
            autoComplete="off"
          />
        )}
        {inApp && <span className="sg-gap" aria-hidden="true" />}
        {canTalk && (
          <button
            type="button"
            className={`sg-tool${dictating ? " is-on" : ""}`}
            aria-label={dictating ? "Stop listening" : "Speak instead of typing"}
            aria-pressed={!!dictating}
            onClick={dictate}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <rect x="9" y="3.5" width="6" height="11" rx="3" />
              <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5" />
            </svg>
          </button>
        )}
        {canTalk && ai && !q.trim() && !sharing.length ? (
          <button
            type="button"
            className="sg-voice"
            aria-label="Voice chat with Umi"
            onClick={() => {
              dictating?.cancel();
              wakeVoice(); // from this tap, so phones let Umi speak
              setTalking(true);
            }}
          >
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d="M5 10v4M9 7v10M13 4.5v15M17 8v8M21 11v2" />
            </svg>
          </button>
        ) : (
          <button type="submit" aria-label="Ask" className="sg-send">
            {inApp ? (
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <path d="M12 19V5M6 11l6-6 6 6" />
              </svg>
            ) : (
              "↑"
            )}
          </button>
        )}
      </form>
      {talking && voice && (
        <VoiceChat
          hear={voice.hear}
          serverVoice={voice.speak}
          ask={(text) => askFree(text, { voice: true, auto: true })}
          onClose={() => setTalking(false)}
        />
      )}
    </div>
  );
}

/**
 * One change Umi prepared: what it is, before → after, and Apply / Preview /
 * Not this. After Apply it's live, with Undo. The field on the page she's on
 * (if any) is updated too, so a later Save there doesn't put the old text back.
 */
function ChangeCard({
  p,
  n,
  onState,
}: {
  p: Proposal;
  n: number;
  /** tells the chat, so Umi knows what's on her site now (and her history keeps it) */
  onState?: (state: NonNullable<Proposal["state"]>, undo: UmiChange | null) => void;
}) {
  const router = useRouter();
  const [state, setStateOnly] = useState<"ready" | "working" | "done" | "undone" | "dismissed">(
    p.state ?? (p.done ? "done" : "ready"),
  );
  const [undo, setUndo] = useState<UmiChange | null>(p.undo ?? null);
  const setState = (s: typeof state, u = undo) => {
    setStateOnly(s);
    if (s !== "working") onState?.(s, u);
  };
  const [error, setError] = useState<string | null>(null);

  const sync = (value: unknown) => {
    if (!p.input || typeof value !== "string" || location.pathname !== p.href) return;
    document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(`[name="${p.input}"]`).forEach((el) => {
      el.value = value;
    });
  };
  const apply = async (change: UmiChange, next: "done" | "undone") => {
    const was = state;
    setStateOnly("working");
    setError(null);
    const r = await applyUmiChange(change).catch(() => null);
    if (!r || !r.ok) {
      setError(r && !r.ok ? r.message : "That didn’t work. Please try again.");
      setStateOnly(was);
      return;
    }
    if (next === "done") setUndo(r.undo);
    sync("value" in change ? change.value : undefined);
    setState(next, next === "done" ? r.undo : undo);
    dispatchEvent(new Event(SITE_CHANGED)); // the snaps reload
    router.refresh();
  };
  const preview = async () => {
    const tab = window.open("", "_blank"); // opened straight away, so it isn't blocked as a pop-up
    const url = await previewUmiChange(p.change).catch(() => null);
    if (tab && url) tab.location.href = url;
    else tab?.close();
  };

  if (state === "dismissed") return null;
  return (
    <div className={`sg-change is-${state}`}>
      <p className="sg-change-label">
        {n ? `Option ${n} · ` : ""}
        {p.label}
      </p>
      {p.image && (
        <div className="sg-pics">
          {p.image.was && state !== "done" && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={p.image.was} alt="" className="sg-pic is-was" />
          )}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={state === "undone" && p.image.was ? p.image.was : p.image.src}
            alt={p.after}
            className="sg-pic"
          />
        </div>
      )}
      {p.before !== "(none)" && state !== "undone" && !p.image && (
        <p className="sg-before">{gold(p.before)}</p>
      )}
      <p className="sg-after">{gold(state === "undone" ? p.before : p.after)}</p>
      {error && <p className="sg-note">{error}</p>}
      <div className="sg-acts">
        {state === "ready" || state === "working" ? (
          <>
            <button
              type="button"
              className="sg-go is-how"
              disabled={state === "working"}
              onClick={() => apply(p.change, "done")}
            >
              {state === "working" ? "Applying…" : "Apply"}
            </button>
            {p.preview && (
              <button type="button" className="sg-go is-light" onClick={preview}>
                Preview
              </button>
            )}
            <button type="button" className="sg-go is-light" onClick={() => setState("dismissed")}>
              Not this
            </button>
          </>
        ) : state === "done" ? (
          <>
            <span className="sg-done">✓ Done, it’s live</span>
            {undo && (
              <button type="button" className="sg-go is-light" onClick={() => apply(undo, "undone")}>
                Undo
              </button>
            )}
            <Link className="sg-go is-light" href={p.href}>
              See it →
            </Link>
          </>
        ) : (
          <>
            <span className="sg-done">↺ Undone</span>
            <button type="button" className="sg-go is-light" onClick={() => apply(p.change, "done")}>
              Redo
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/** A mouse and a keyboard: focusing the message box won't summon an on-screen keyboard */
const onComputer = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

/** The message box grows with what she writes (up to about six lines) */
function grow(el: HTMLTextAreaElement) {
  el.style.height = "auto";
  el.style.height = `${Math.min(el.scrollHeight, 168)}px`;
}

const SUGGESTIONS = [
  {
    title: "Add work to my portfolio",
    sub: "Share photos or a reel, I’ll place them",
    text: "Add these to my portfolio: ",
    pick: true,
    icon: "M4 7.5A2.5 2.5 0 0 1 6.5 5h11A2.5 2.5 0 0 1 20 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-11A2.5 2.5 0 0 1 4 16.5zM4 15l4.5-4.5 4 4 2.5-2.5L20 17M15.5 9.5h.01",
  },
  {
    title: "Hooks for a UGC ad",
    sub: "Scroll-stopping first lines",
    text: "Write me 5 scroll-stopping hooks for a UGC ad about ",
    icon: "M5 6.5h14M5 12h9M5 17.5h11",
  },
  {
    title: "A new hero picture",
    sub: "Painted in your brand’s style",
    text: "Make me a new hero picture: ",
    icon: "M12 3.5l1.9 5.1 5.1 1.9-5.1 1.9-1.9 5.1-1.9-5.1L5 10.5l5.1-1.9z",
  },
  {
    title: "Plan a CaitlyGen video",
    sub: "Brief it, then send it as a draft",
    text: "Help me plan a CaitlyGen video for ",
    icon: "M5 7.5A2.5 2.5 0 0 1 7.5 5h6A2.5 2.5 0 0 1 16 7.5v9a2.5 2.5 0 0 1-2.5 2.5h-6A2.5 2.5 0 0 1 5 16.5zM16 10l4-2.5v9L16 14",
  },
];

/** The Umi app's first screen: Umi, a greeting for the time of day, and ideas to start from */
function Welcome({
  onPick,
  onGuide,
}: {
  onPick: (text: string, pick?: boolean) => void;
  onGuide: () => void;
}) {
  const [hello, setHello] = useState("Hello");
  useEffect(() => {
    const h = new Date().getHours();
    setHello(h < 5 ? "Still up" : h < 12 ? "Good morning" : h < 18 ? "Good afternoon" : "Good evening");
  }, []);
  return (
    <section className="sg-welcome" aria-labelledby="sg-hello">
      <span className="sg-welcome-umi">
        <Umi size={76} />
      </span>
      <h2 id="sg-hello">
        {hello}, <em>Oméa</em>
      </h2>
      <p>What shall we create today?</p>
      <div className="sg-ideas">
        {SUGGESTIONS.map((x) => (
          <button key={x.title} type="button" className="sg-idea" onClick={() => onPick(x.text, x.pick)}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
              <path d={x.icon} />
            </svg>
            <b>{x.title}</b>
            <span>{x.sub}</span>
          </button>
        ))}
      </div>
      <button type="button" className="sg-guide-link" onClick={onGuide}>
        Or browse your guide →
      </button>
    </section>
  );
}

/**
 * Umi's words, set like a good chat app: paragraphs, numbered and bulleted
 * lists. `live`: each word is its own span, so new words fade in as they come.
 */
function Rich({ text, live = false }: { text: string; live?: boolean }) {
  let w = 0; // a running word count, so each word keeps its key as more arrive
  const words = (line: string) =>
    live
      ? line.split(/(\s+)/).map((part) =>
          !part || /^\s+$/.test(part) ? (
            part
          ) : (
            <span key={w++} className="sg-w">
              {part}
            </span>
          ),
        )
      : line;
  type Block = { kind: "p" | "ol" | "ul"; lines: string[] };
  const blocks: Block[] = [];
  for (const raw of text.split("\n")) {
    const line = raw.trimEnd();
    const kind = /^\s*\d+[.)]\s+/.test(line)
      ? "ol"
      : /^\s*[-•*]\s+/.test(line)
        ? "ul"
        : line.trim()
          ? "p"
          : null;
    if (!kind) {
      blocks.push({ kind: "p", lines: [] }); // a blank line ends a paragraph
      continue;
    }
    const body = kind === "p" ? line : line.replace(/^\s*(\d+[.)]|[-•*])\s+/, "");
    const last = blocks.at(-1);
    if (last && last.kind === kind && (kind !== "p" || last.lines.length)) last.lines.push(body);
    else blocks.push({ kind, lines: [body] });
  }
  return (
    <div className="sg-rich" role={live ? "text" : undefined} aria-label={live ? text : undefined}>
      {blocks
        .filter((b) => b.lines.length)
        .map((b, i) =>
          b.kind === "p" ? (
            <p key={i}>
              {b.lines.map((l, j) => (
                <span key={j}>
                  {j > 0 && <br />}
                  {words(l)}
                </span>
              ))}
            </p>
          ) : b.kind === "ol" ? (
            <ol key={i}>
              {b.lines.map((l, j) => (
                <li key={j}>{words(l)}</li>
              ))}
            </ol>
          ) : (
            <ul key={i}>
              {b.lines.map((l, j) => (
                <li key={j}>{words(l)}</li>
              ))}
            </ul>
          ),
        )}
    </div>
  );
}

/**
 * A new reply, appearing word by word (like a reply being written), each word
 * fading in. Long replies go faster, so none takes more than about 3 seconds.
 * Straight away under reduced motion. Keeps the chat scrolled to the bottom
 * while she's there.
 */
function Reveal({ text, onDone }: { text: string; onDone: () => void }) {
  const words = useRef(text.split(/(\s+)/));
  const [shown, setShown] = useState(0);
  const me = useRef<HTMLDivElement>(null);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    const total = words.current.length;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShown(total);
      done.current();
      return;
    }
    // A steady pace, in step with the screen's own frames: about 3 seconds at
    // most, a few words at a time (fewer re-draws than one word per frame)
    const perMs = Math.max(0.03, total / 3000);
    let start = 0;
    let raf = 0;
    let last = 0;
    const frame = (now: number) => {
      start ||= now;
      const at = Math.min(total, Math.ceil((now - start) * perMs));
      if (at !== last && (at - last >= 3 || at === total || now - start > 60)) {
        last = at;
        setShown(at);
        const list = me.current?.closest(".sg-list");
        if (list && list.scrollHeight - list.scrollTop - list.clientHeight < 160)
          list.scrollTop = list.scrollHeight;
      }
      if (at >= total) return done.current();
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div ref={me}>
      <Rich text={words.current.slice(0, shown).join("")} live />
    </div>
  );
}

/** What Umi's changes in a message did, for the AI's view of the chat */
function changesNote(proposals: Proposal[] | undefined): string {
  if (!proposals?.length) return "";
  const lines = proposals.map((p) => {
    const st = p.state ?? (p.done ? "done" : "ready");
    const what =
      st === "done" ? "Done" : st === "undone" ? "Undone" : st === "dismissed" ? "Not wanted" : "Offered";
    return `- ${what}: ${p.label}: ${p.before} → ${p.after}`;
  });
  return `\n[Changes on her site:\n${lines.join("\n")}]`;
}

/** The pages to snap for a message: where its applied changes show (two at most) */
function snapsOf(proposals: Proposal[] | undefined): string[] {
  const live = (proposals ?? []).filter((p) => p.view && (p.state ?? (p.done ? "done" : "ready")) === "done");
  return [...new Set(live.map((p) => p.view!))].slice(0, 2);
}

/** *word* shows as gold italic, as it will on the site */
function gold(text: string) {
  return text.split(/\*([^*]+)\*/g).map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part));
}

/** Wait a few seconds, or until she comes back to the app (then check at once) */
const pause = (ms: number) =>
  new Promise<void>((resolve) => {
    const back = () => document.visibilityState === "visible" && done();
    const done = () => {
      clearTimeout(t);
      document.removeEventListener("visibilitychange", back);
      resolve();
    };
    const t = setTimeout(done, ms);
    document.addEventListener("visibilitychange", back);
  });

/**
 * The reply Umi saved to the chat on the server, after her latest question
 * (checked every few seconds until `until`, and at least once).
 */
async function savedReply(chatId: string, asked: string, until: number): Promise<SavedMessage | null> {
  do {
    const chat = await getUmiChat(chatId).catch(() => null);
    const list = chat?.messages ?? [];
    const last = list.map((m) => m.from).lastIndexOf("you");
    if (last >= 0 && list[last].text === asked) {
      const answer = list.slice(last + 1).find((m) => m.from === "umi");
      if (answer) return answer;
    }
    if (Date.now() >= until) break;
    await pause(4000);
  } while (Date.now() < until + 4000);
  return null;
}

/** A chat message, for the history (what it said and what it showed) */
function toSaved(m: Msg): SavedMessage {
  const data: Record<string, unknown> = {};
  if (m.entry) data.entry = m.entry.id;
  if (m.acts) data.acts = m.acts.id;
  if (m.topics) data.topics = m.topics;
  if (m.proposals?.length) data.proposals = m.proposals;
  if (m.problems?.length) data.problems = m.problems;
  if (m.ai) data.ai = true;
  if (m.memoryId) data.memoryId = m.memoryId;
  if (m.studio?.length) data.studio = m.studio;
  if (m.pictures?.length) data.pictures = m.pictures;
  if (m.sources?.length) data.sources = m.sources;
  if (m.news) data.news = m.news;
  // her files, without what Umi looked at (the thumbnail is enough later)
  if (m.files?.length) data.files = m.files.map((f) => ({ ...f, eye: undefined }));
  return {
    from: m.from,
    text: m.text ?? "",
    data: Object.keys(data).length ? (JSON.parse(JSON.stringify(data)) as SavedMessage["data"]) : null,
  };
}

/** …and back, when an old chat is reopened */
function fromSaved(m: SavedMessage, id: number): Msg {
  const d = (m.data && typeof m.data === "object" ? m.data : {}) as Record<string, unknown>;
  const find = (x: unknown) => (typeof x === "string" ? GUIDE.find((g) => g.id === x) : undefined);
  return {
    id,
    from: m.from,
    text: m.text || undefined,
    entry: find(d.entry),
    acts: find(d.acts),
    topics:
      d.topics === "all" || CATS.some((c) => c.id === d.topics) ? (d.topics as Msg["topics"]) : undefined,
    proposals: Array.isArray(d.proposals) ? (d.proposals as Proposal[]) : undefined,
    problems: Array.isArray(d.problems) ? (d.problems as string[]) : undefined,
    ai: d.ai === true,
    memoryId: typeof d.memoryId === "string" ? d.memoryId : undefined,
    studio: Array.isArray(d.studio) ? (d.studio as StudioLink[]) : undefined,
    pictures: Array.isArray(d.pictures) ? (d.pictures as Picture[]) : undefined,
    sources: Array.isArray(d.sources) ? (d.sources as Source[]) : undefined,
    news:
      d.news && typeof d.news === "object" && typeof (d.news as { videoId?: unknown }).videoId === "string"
        ? (d.news as Msg["news"])
        : undefined,
    // files from an earlier chat: shown, and still there for Umi to use
    ...(Array.isArray(d.files)
      ? {
          files: (d.files as Shared[])
            .filter((f) => f && typeof f.id === "string")
            .map((f) => ({ ...f, thumb: typeof f.thumb === "string" ? f.thumb : "", eye: "" })),
        }
      : {}),
  };
}
