"use client";

import { useState } from "react";
import { draftEnquiryReply } from "@/app/admin/actions/umi";

/**
 * "✦ Draft a reply with Umi" on an enquiry: Umi (Claude) summarises the brief
 * and writes a reply in Caitly's voice. She edits it here, then opens it in her
 * email app (or copies it). Nothing is sent by Umi.
 */
export function UmiReply({ id, email }: { id: string; email: string }) {
  const [state, setState] = useState<"idle" | "working" | "ready" | "failed">("idle");
  const [summary, setSummary] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [copied, setCopied] = useState(false);

  const draft = async () => {
    setState("working");
    const d = await draftEnquiryReply(id).catch(() => null);
    if (!d) return setState("failed");
    setSummary(d.summary);
    setSubject(d.subject);
    setBody(d.body);
    setState("ready");
  };
  const mailto = `mailto:${encodeURIComponent(email)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;

  return (
    <section className="a-panel a-umi-reply" aria-labelledby="umi-reply">
      <h2 id="umi-reply">✦ Reply with Umi</h2>
      {state === "idle" || state === "failed" ? (
        <>
          <p className="a-hint">
            Umi reads the brief and drafts a reply in your voice, suggesting a package if one fits. You check
            it, then send it from your own email. Umi uses Claude for this, which doesn’t learn from your
            clients’ messages.
          </p>
          {state === "failed" && (
            <p className="a-error">Umi couldn’t draft this just now. Please try again in a moment.</p>
          )}
          <button type="button" className="a-btn" onClick={draft}>
            Draft a reply
          </button>
        </>
      ) : state === "working" ? (
        <p className="a-umi-look" role="status">
          ✦ Umi is reading the brief and writing…
        </p>
      ) : (
        <>
          {summary && (
            <p>
              <b>In short:</b> {summary}
            </p>
          )}
          <div className="a-field">
            <label htmlFor="umi-subject">Subject</label>
            <input id="umi-subject" value={subject} onChange={(e) => setSubject(e.target.value)} />
          </div>
          <div className="a-field">
            <label htmlFor="umi-body">Your reply (edit anything)</label>
            <textarea id="umi-body" rows={12} value={body} onChange={(e) => setBody(e.target.value)} />
          </div>
          <div className="a-quick">
            <a className="a-btn primary" href={mailto}>
              Open in my email
            </a>
            <button
              type="button"
              className="a-btn ghost"
              onClick={async () => {
                await navigator.clipboard.writeText(`${subject}\n\n${body}`).catch(() => {});
                setCopied(true);
              }}
            >
              {copied ? "Copied ✓" : "Copy"}
            </button>
            <button type="button" className="a-btn ghost" onClick={draft}>
              Write another
            </button>
          </div>
        </>
      )}
    </section>
  );
}
