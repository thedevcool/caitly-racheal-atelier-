"use client";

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
  umiVoice,
} from "@/app/admin/actions/umi";
import type { Proposal, UmiChange } from "@/lib/umiChanges";
import { saveUmiMessages, type SavedMessage } from "@/app/admin/actions/umiChats";
import { answer, CATS, GUIDE, type GuideCat, type GuideEntry } from "@/lib/guide";
import { Umi } from "./Umi";
import { canListen, listen, shrinkImage, wakeVoice, type Listening } from "@/components/umi/voice";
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
  /** a picture she shared: `image` is sent to Umi, `thumb` is shown and kept in her history */
  image?: string;
  thumb?: string;
};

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
  /** the Umi app (/chat): full screen, every message saved to this chat's history */
  app?: { chatId: string | null; history?: SavedMessage[]; onChat?: (id: string) => void };
}) {
  const [msgs, setMsgs] = useState<Msg[]>(() =>
    app?.history?.length
      ? app.history.map((m, i) => fromSaved(m, i))
      : [
          {
            id: 0,
            from: "umi",
            text: app
              ? "Hi Caitly! I’m Umi, your personal AI. Ask me anything: your portfolio, ideas for CaitlyGen, scripts, captions, your brand. Or tell me what to change on your site and I’ll prepare it."
              : "Hi Caitly! What would you like to do? Pick a topic, or ask me in your own words.",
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
  const input = useRef<HTMLInputElement>(null);
  const n = useRef(msgs.length);
  // App: a picture to send, her voice, and voice chat
  const [pic, setPic] = useState<{ full: string; thumb: string } | null>(null);
  const [picNote, setPicNote] = useState<string | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const [voice, setVoice] = useState<{ hear: boolean; speak: boolean } | null>(null);
  const [dictating, setDictating] = useState<Listening | null>(null);
  const [talking, setTalking] = useState(false);
  const canTalk = inApp && !!voice && canListen(voice.hear);

  useEffect(() => {
    input.current?.focus({ preventScroll: true });
    if (inApp) return; // the app has nothing to close
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [onClose, inApp]);

  // App: save new messages to this chat's history (her first message starts the chat)
  useEffect(() => {
    if (!app || typing) return;
    const fresh = msgs.slice(saved.current);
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
    if (inApp)
      umiVoice()
        .then(setVoice)
        .catch(() => setVoice({ hear: false, speak: false }));
  }, [inApp]);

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
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: "smooth" });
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
    o: { image?: { full: string; thumb: string }; voice?: boolean } = {},
  ): Promise<string | null> => {
    if (!ai && o.image) {
      setMsgs((m) => [
        ...m,
        {
          id: n.current++,
          from: "you",
          text: text || undefined,
          image: o.image!.full,
          thumb: o.image!.thumb,
        },
        {
          id: n.current++,
          from: "umi",
          text: "I’d love to see it, but my AI helpers aren’t switched on yet. Ask your developer to add an AI key, and I’ll be ready.",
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
      ...(o.image ? { image: o.image.full, thumb: o.image.thumb } : {}),
    };
    const history = [...msgs, mine]
      .filter((m) => (m.text || m.image) && !m.topics)
      .map((m) => ({ from: m.from, text: m.text ?? "", ...(m.image ? { image: m.image } : {}) }));
    setMsgs((m) => [...m, mine]);
    setTyping(true);
    const reply = await askUmiAction(history, { voice: o.voice }).catch(() => null);
    setTyping(false);
    if (!reply) {
      // the AI couldn't answer just now: fall back to the guidebook
      const entry = answer(text);
      setMsgs((m) => [
        ...m,
        entry
          ? { id: n.current++, from: "umi", entry }
          : { id: n.current++, from: "umi", text: "I couldn’t think just now. Here’s what I can help with:" },
        ...(entry ? [] : [{ id: n.current++, from: "umi" as const, topics: "all" as const }]),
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
        memoryId: reply.memoryId,
        proposals: reply.proposals,
        problems: reply.problems,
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
      input.current?.focus();
    });
  };

  const choosePicture = async (file: File | undefined) => {
    if (!file) return;
    setPicNote(null);
    const shrunk = await shrinkImage(file);
    if (!shrunk) return setPicNote("I couldn’t open that picture. Try a JPG, PNG or a screenshot.");
    setPic(shrunk);
    input.current?.focus();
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
        {msgs.map((m) =>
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
              {m.thumb && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={m.thumb} alt="The picture you shared" className="sg-shared" />
              )}
              {m.text && <p className="sg-text">{m.text}</p>}
              {m.proposals?.map((p, i) => (
                <ChangeCard key={i} p={p} n={m.proposals!.length > 1 ? i + 1 : 0} />
              ))}
              {!!m.problems?.length && (
                <p className="sg-note">I couldn’t prepare everything: {m.problems.join(" ")}</p>
              )}
              {m.acts && <Acts e={m.acts} />}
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
            </div>
          ),
        )}
        {typing && (
          <div className="sg-msg from-umi sg-typing" aria-label="Umi is typing">
            <i />
            <i />
            <i />
          </div>
        )}
      </div>
      {inApp && (pic || picNote) && (
        <div className="sg-attach">
          {pic && (
            <span className="sg-attach-pic">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pic.thumb} alt="The picture you’re sending" />
              <button type="button" aria-label="Remove the picture" onClick={() => setPic(null)}>
                ×
              </button>
            </span>
          )}
          {picNote && <p className="sg-note">{picNote}</p>}
        </div>
      )}
      <form
        className={`sg-ask${inApp ? " has-tools" : ""}`}
        onSubmit={(e) => {
          e.preventDefault();
          const text = q.trim();
          if (!text && !pic) return;
          dictating?.cancel();
          setQ("");
          const image = pic ?? undefined;
          setPic(null);
          setPicNote(null);
          void askFree(text, { image });
        }}
      >
        {inApp && (
          <>
            <input
              ref={picker}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                void choosePicture(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              className="sg-tool"
              aria-label="Add a picture"
              onClick={() => picker.current?.click()}
            >
              <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
                <rect x="3.5" y="5" width="17" height="14" rx="3" />
                <circle cx="9" cy="10" r="1.8" />
                <path d="m5 17 4.5-4.5 3 3 2.5-2.5L19 17" />
              </svg>
            </button>
          </>
        )}
        <label className="sr-only" htmlFor="sg-q">
          Ask Umi
        </label>
        <input
          ref={input}
          id="sg-q"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={
            dictating
              ? "Listening…"
              : pic
                ? "Ask me about it…"
                : ai
                  ? "Ask me anything, or ask me to do it…"
                  : "Ask me how to…"
          }
          autoComplete="off"
        />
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
        {canTalk && ai && !q.trim() && !pic ? (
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
          <button type="submit" aria-label="Ask">
            ↑
          </button>
        )}
      </form>
      {talking && voice && (
        <VoiceChat
          hear={voice.hear}
          serverVoice={voice.speak}
          ask={(text) => askFree(text, { voice: true })}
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
function ChangeCard({ p, n }: { p: Proposal; n: number }) {
  const router = useRouter();
  const [state, setState] = useState<"ready" | "working" | "done" | "undone" | "dismissed">("ready");
  const [undo, setUndo] = useState<UmiChange | null>(null);
  const [error, setError] = useState<string | null>(null);

  const sync = (value: unknown) => {
    if (!p.input || typeof value !== "string" || location.pathname !== p.href) return;
    document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(`[name="${p.input}"]`).forEach((el) => {
      el.value = value;
    });
  };
  const apply = async (change: UmiChange, next: "done" | "undone") => {
    const was = state;
    setState("working");
    setError(null);
    const r = await applyUmiChange(change).catch(() => null);
    if (!r || !r.ok) {
      setError(r && !r.ok ? r.message : "That didn’t work. Please try again.");
      setState(was);
      return;
    }
    if (next === "done") setUndo(r.undo);
    sync("value" in change ? change.value : undefined);
    setState(next);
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
          <span className="sg-done">↺ Undone</span>
        )}
      </div>
    </div>
  );
}

/** *word* shows as gold italic, as it will on the site */
function gold(text: string) {
  return text.split(/\*([^*]+)\*/g).map((part, i) => (i % 2 ? <em key={i}>{part}</em> : part));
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
  if (m.thumb) data.image = m.thumb;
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
    // a picture from an earlier chat: shown, and still there for Umi to look at
    ...(typeof d.image === "string" && d.image.startsWith("data:image/")
      ? { image: d.image, thumb: d.image }
      : {}),
  };
}
