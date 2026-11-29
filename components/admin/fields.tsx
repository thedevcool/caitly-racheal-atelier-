"use client";

import {
  useId,
  useState,
  type InputHTMLAttributes,
  type ReactNode,
  type TextareaHTMLAttributes,
} from "react";
import { useFieldError } from "./AdminForm";

type Base = { label: string; name: string; hint?: ReactNode };

/** Text fields Umi offers to write: every text area, plus these short ones. */
const WRITABLE = new Set([
  "heroHeadline",
  "heroCtaPrimary",
  "heroCtaSecondary",
  "contactHeadline",
  "contactButton",
  "headline",
  "ctaLabel",
  "galleryTitle",
  "galleryCaption",
  "title",
  "hook",
  "seoTitle",
]);
/** Never written by Umi: a client's own words must be theirs. */
const NOT_WRITABLE = new Set(["quote"]);

/**
 * "✦ Write with Umi": opens Umi's chat with a request to write this field,
 * with enough context (the page, the item, the current text) to propose
 * options she can Apply. (Picked up by components/admin/AdminHelp.tsx.)
 */
function writeWithUmi(button: HTMLButtonElement, label: string, field: string) {
  const form = button.closest("form");
  const el = form?.elements.namedItem(field);
  const current = el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement ? el.value.trim() : "";
  const hidden = (n: string) => (form?.elements.namedItem(n) as HTMLInputElement | null)?.value;
  const item = [
    document.querySelector("h1")?.textContent?.trim(),
    hidden("slug") && `room ${hidden("slug")}`,
    hidden("id") && `id ${hidden("id")}`,
  ]
    .filter(Boolean)
    .join(", ");
  const text =
    `Write 3 options for “${label}” (field ${field}) on ${item || location.pathname}.` +
    (current ? ` It currently says: “${current.slice(0, 400)}”.` : " It’s empty right now.");
  dispatchEvent(new CustomEvent("umi-ask", { detail: text }));
}

function Wrap({
  label,
  hint,
  error,
  id,
  write,
  children,
}: {
  label: string;
  hint?: ReactNode;
  error?: string;
  id: string;
  /** the field name, when Umi may write it */
  write?: string;
  children: ReactNode;
}) {
  return (
    <div className={error ? "a-field has-error" : "a-field"}>
      <div className="a-label-row">
        <label htmlFor={id}>{label}</label>
        {write && (
          <button
            type="button"
            className="a-umi-write"
            onClick={(e) => writeWithUmi(e.currentTarget, label, write)}
            aria-label={`Write “${label}” with Umi`}
          >
            ✦ Write with Umi
          </button>
        )}
      </div>
      {children}
      {hint && (
        <p className="a-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
      {error && (
        <p className="a-error" id={`${id}-error`}>
          {error}
        </p>
      )}
    </div>
  );
}

const describedBy = (id: string, hint?: ReactNode, error?: string) =>
  [hint ? `${id}-hint` : "", error ? `${id}-error` : ""].filter(Boolean).join(" ") || undefined;

export function TextField({ label, name, hint, ...rest }: Base & InputHTMLAttributes<HTMLInputElement>) {
  const id = useId();
  const error = useFieldError(name);
  return (
    <Wrap
      label={label}
      hint={hint}
      error={error}
      id={id}
      write={WRITABLE.has(name) && rest.type !== "email" && rest.type !== "url" ? name : undefined}
    >
      <input
        id={id}
        name={name}
        aria-invalid={!!error || undefined}
        aria-describedby={describedBy(id, hint, error)}
        {...rest}
      />
    </Wrap>
  );
}

export function TextArea({
  label,
  name,
  hint,
  maxLength,
  ...rest
}: Base & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const id = useId();
  const error = useFieldError(name);
  const [len, setLen] = useState(String(rest.defaultValue ?? "").length);
  return (
    <Wrap
      label={label}
      hint={
        maxLength ? (
          <>
            {hint}{" "}
            <span className="a-count">
              {len} / {maxLength}
            </span>
          </>
        ) : (
          hint
        )
      }
      error={error}
      id={id}
      write={NOT_WRITABLE.has(name) ? undefined : name}
    >
      <textarea
        id={id}
        name={name}
        maxLength={maxLength}
        onInput={(e) => setLen(e.currentTarget.value.length)}
        aria-invalid={!!error || undefined}
        aria-describedby={describedBy(id, hint || maxLength, error)}
        {...rest}
      />
    </Wrap>
  );
}

export function Select({
  label,
  name,
  hint,
  options,
  defaultValue,
}: Base & { options: { value: string; label: string }[]; defaultValue?: string }) {
  const id = useId();
  const error = useFieldError(name);
  return (
    <Wrap label={label} hint={hint} error={error} id={id}>
      <select id={id} name={name} defaultValue={defaultValue} aria-describedby={describedBy(id, hint, error)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </Wrap>
  );
}

export function Toggle({ label, name, hint, defaultChecked }: Base & { defaultChecked?: boolean }) {
  const id = useId();
  return (
    <div className="a-toggle">
      <input
        type="checkbox"
        id={id}
        name={name}
        defaultChecked={defaultChecked}
        aria-describedby={hint ? `${id}-hint` : undefined}
      />
      <label htmlFor={id}>
        <span className="a-switch" aria-hidden="true" />
        {label}
      </label>
      {hint && (
        <p className="a-hint" id={`${id}-hint`}>
          {hint}
        </p>
      )}
    </div>
  );
}

/** Group of fields with a heading */
export function Fieldset({
  legend,
  children,
  note,
}: {
  legend: string;
  children: ReactNode;
  note?: ReactNode;
}) {
  return (
    <fieldset className="a-fieldset">
      <legend>{legend}</legend>
      {note && <p className="a-hint">{note}</p>}
      {children}
    </fieldset>
  );
}
