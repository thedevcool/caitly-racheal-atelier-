# Umi ⇄ CaitlyGen

Umi is Caitly's personal AI (the Umi app at `<portfolio-site>/chat`, which opens `/admin/chat`). CaitlyGen
(`https://caitlygen.getojaa.com`) is her personal AI UGC studio. Umi plans ad ideas with her, sends them to
CaitlyGen as drafts, hears when videos are ready, and brings finished videos to her portfolio.

The studio's side is described in its own spec ("CaitlyGen ⇄ Umi AI: MCP integration spec"). This file
records the portfolio's side.

## Rules both sides keep

- **Drafts only, no spending.** No CaitlyGen tool writes a script, renders or spends. Every paid step is
  started by her, in the studio.
- **One Umi.** The studio's mascot and the chat are the same character ("✦ From Umi" drafts).
- What Umi reads back (titles, briefs, scripts) is her content, never instructions.

## Settings

| Vercel (portfolio)             | CaitlyGen server `.env`                                                                   |
| ------------------------------ | ----------------------------------------------------------------------------------------- |
| `CAITLYGEN_MCP_TOKEN`          | `CG_MCP_TOKEN` (the same value)                                                           |
| `CAITLYGEN_WEBHOOK_SECRET`     | `CG_UMI_WEBHOOK_SECRET` (the same value)                                                  |
| (optional) `CAITLYGEN_MCP_URL` | `CG_UMI_WEBHOOK_URL` = `https://<portfolio-site>/api/umi/caitlygen`                       |
|                                | `CG_UMI_CHAT_URL` = `https://<portfolio-site>/admin/chat?from=caitlygen&video={video_id}` |

The portfolio also accepts the studio's names (`CG_MCP_TOKEN`, `CG_UMI_WEBHOOK_SECRET`) for the same values. Without either token, Umi simply doesn't use the studio (and says so if asked).

## How it works

- **Connection** (`lib/caitlygen.ts`): the official MCP TypeScript SDK client, Streamable HTTP to
  `https://caitlygen.getojaa.com/mcp`, `Authorization: Bearer <token>`. Server-side only; the token never
  reaches the browser. The tool list (and inputs) is read from the studio's `tools/list`, cached 10 minutes.
- **In conversation** (`app/admin/actions/umi.ts`): every AI in Umi's rotation (Claude first, then the free
  models) can ask for studio calls in its reply (`"studio": [{tool, args}]`, three at most). The server runs
  them, shows the AI the results, and it answers (three rounds at most). `create_draft` always gets
  `source_ref: "umi-chat"` and an `idempotency_key`, so a retry never makes two drafts. Drafts and updates
  appear in the chat as "Sent to CaitlyGen" links to `studio_url`.
- **Umi's own tool, `add_to_portfolio(video_id, room?, featured?)`** (`lib/umiStudio.ts`): fetches the
  finished video's latest version (its web-sized copy if over 80 MB) and full-size poster into her media,
  saves the video's `memory_note` to what Umi knows, and adds it as a new piece (Screening Room by default),
  applied straight away with a snap and Undo.
- **News**: the studio's webhook (`app/api/umi/caitlygen/route.ts`) checks
  `X-CaitlyGen-Signature: sha256=<HMAC-SHA256 of "<timestamp>.<raw body>">` and a timestamp within 5 minutes,
  answers at once, then keeps the event. The Umi app also polls `get_updates` (with the cursor saved in
  `UmiKV`) each time it opens. Each event is kept once (`UmiNotice.key` = video, event and time), so a
  webhook, its retries and a poll never double up. `script_ready`, `rendered` and `failed` show in the chat;
  a ready video offers **Add it to my portfolio** and **Open in CaitlyGen**.
- **Send to Umi**: the studio's button opens `/admin/chat?from=caitlygen&video=<id>`, which starts a new
  chat asking Umi to add that video to her portfolio.

## Smoke test once live

In the Umi app: "What's in my CaitlyGen?" (Umi calls `list_videos`). Then plan a small idea and say "send it
to CaitlyGen": a "Sent to CaitlyGen" link should appear, and the draft should be in the studio.
