"use client";

import { useEffect, useId, useRef, useState } from "react";
import { translateToKorean } from "@/app/admin/actions/translate";
import { joinPair, splitPair } from "@/lib/korean";
import { useFieldError } from "./AdminForm";

type Status = "idle" | "working" | "google" | "mymemory" | "failed";

/**
 * A Korean line that writes itself. Caitly types English; the Korean is
 * translated for her (Google with a key, a free service without) and saved
 * with it. Two kinds:
 * - pair: the line is "Korean · English" (e.g. "숨을 불어넣다 · to breathe life
 *   into"); she edits only the English half.
 * - from: the Korean follows another field in the same form (a room's Korean
 *   name follows its English name).
 * She can always switch to typing the Korean herself. Nothing is translated
 * until she changes the English, so existing Korean is never touched.
 */
export function KoreanField({
  label,
  name,
  defaultValue,
  from,
  hint,
  optional = false,
}: {
  label: string;
  name: string;
  defaultValue: string;
  from?: string;
  hint?: string;
  optional?: boolean;
}) {
  const id = useId();
  const error = useFieldError(name);
  const first = from ? { ko: defaultValue, en: "", sep: " · " } : splitPair(defaultValue);
  const [en, setEn] = useState(first.en);
  const [ko, setKo] = useState(first.ko);
  const [manual, setManual] = useState(false);
  const [status, setStatus] = useState<Status>("idle");
  const hidden = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const latest = useRef(0);

  const translate = (text: string) => {
    clearTimeout(timer.current);
    if (!text.trim()) {
      if (optional || from) setKo("");
      setStatus("idle");
      return;
    }
    setStatus("working");
    timer.current = setTimeout(async () => {
      const ticket = ++latest.current;
      const out = await translateToKorean(text).catch(() => null);
      if (ticket !== latest.current) return; // a newer edit is on its way
      if (!out) return setStatus("failed");
      setKo(out.text);
      setStatus(out.by);
      // let the form know something changed (unsaved-changes tracking)
      hidden.current?.dispatchEvent(new Event("input", { bubbles: true }));
    }, 700);
  };

  // "from": follow the source field (e.g. the room's English name)
  useEffect(() => {
    if (!from) return;
    const form = hidden.current?.form;
    const src = form?.elements.namedItem(from);
    if (!(src instanceof HTMLInputElement)) return;
    const onInput = () => {
      if (!manualRef.current) translate(src.value);
    };
    src.addEventListener("input", onInput);
    return () => src.removeEventListener("input", onInput);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [from]);
  const manualRef = useRef(manual);
  manualRef.current = manual;

  const value = from ? ko : joinPair(ko, en, first.sep);
  const note =
    status === "working"
      ? "Translating…"
      : status === "google"
        ? "Translated by Google"
        : status === "mymemory"
          ? "Translated automatically"
          : status === "failed"
            ? "Couldn’t translate just now. Tap “Type the Korean myself”, or try again in a moment."
            : from
              ? "Written for you when you change the name."
              : "Written for you when you change the English.";

  return (
    <div className={error ? "a-field a-kofield has-error" : "a-field a-kofield"}>
      <input ref={hidden} type="hidden" name={name} value={value} />
      {!from && (
        <>
          <label htmlFor={`${id}-en`}>{label}</label>
          <input
            id={`${id}-en`}
            value={en}
            onChange={(e) => {
              setEn(e.target.value);
              if (!manual) translate(e.target.value);
            }}
            aria-describedby={`${id}-ko`}
            aria-invalid={!!error || undefined}
          />
        </>
      )}
      {from && <span className="a-label">{label}</span>}
      {manual ? (
        <div className="a-ko-manual">
          <label htmlFor={`${id}-ko-input`} className="a-hint">
            Korean
          </label>
          <input id={`${id}-ko-input`} lang="ko" value={ko} onChange={(e) => setKo(e.target.value)} />
        </div>
      ) : (
        <p className="a-ko-out" id={`${id}-ko`} aria-live="polite" data-status={status}>
          <span className="a-ko-tag">한국어</span>
          <span lang="ko" className="ko">
            {ko || "—"}
          </span>
        </p>
      )}
      <p className="a-hint">
        {!manual && note}{" "}
        <button
          type="button"
          className="a-ko-switch"
          onClick={() => {
            setManual((m) => !m);
            setStatus("idle");
          }}
        >
          {manual ? "Translate it for me" : "Type the Korean myself"}
        </button>
        {status === "failed" && !manual && (
          <>
            {" · "}
            <button
              type="button"
              className="a-ko-switch"
              onClick={() => translate(from ? currentSource() : en)}
            >
              Try again
            </button>
          </>
        )}
      </p>
      {hint && <p className="a-hint">{hint}</p>}
      {error && (
        <p className="a-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );

  function currentSource() {
    const src = hidden.current?.form?.elements.namedItem(from!);
    return src instanceof HTMLInputElement ? src.value : "";
  }
}
