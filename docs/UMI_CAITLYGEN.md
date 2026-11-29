# Umi ↔ CaitlyGen: what each side needs

Umi is Caitly's personal AI (the Umi app at `<portfolio-site>/chat`, which opens `/admin/chat`). CaitlyGen
(`https://caitlygen.getojaa.com`) is her personal AI UGC studio. The goal: start an idea in Umi, make it in
CaitlyGen, come back to Umi, and have Umi put the finished piece on her portfolio.

This file is the brief for the CaitlyGen side, and records what Umi already does.

---

## Part 1 — CaitlyGen as an installable app that Umi can open

Umi's **Tools → CaitlyGen** opens `https://caitlygen.getojaa.com` in a new window. For that to open the
**installed CaitlyGen app** (when it is installed), CaitlyGen needs:

1. **A web app manifest**, linked from every page:
   `<link rel="manifest" href="/manifest.webmanifest">`

   ```json
   {
     "id": "/",
     "name": "CaitlyGen",
     "short_name": "CaitlyGen",
     "start_url": "/",
     "scope": "/",
     "display": "standalone",
     "background_color": "#0b0b0c",
     "theme_color": "#0b0b0c",
     "icons": [
       { "src": "/icons/192.png", "sizes": "192x192", "type": "image/png", "purpose": "any" },
       { "src": "/icons/512.png", "sizes": "512x512", "type": "image/png", "purpose": "any" },
       { "src": "/icons/maskable-512.png", "sizes": "512x512", "type": "image/png", "purpose": "maskable" }
     ],
     "launch_handler": { "client_mode": ["navigate-existing", "auto"] },
     "handle_links": "preferred"
   }
   ```

   - `scope: "/"` must cover every page Umi links to.
   - `launch_handler` makes a link reuse the open CaitlyGen window instead of opening a second one.
   - `handle_links: "preferred"` asks Chrome to open CaitlyGen links in the installed app.

2. **HTTPS** on `caitlygen.getojaa.com`. It's already there.
3. **A small service worker** that registers on load. Some Chrome versions still use one to decide whether an
   app can be installed; it also makes the app start faster.
4. **Apple tags for iPhone installs:**
   `<meta name="apple-mobile-web-app-capable" content="yes">` and
   `<link rel="apple-touch-icon" href="/icons/180.png">`.

**What to expect:**

- **Android:** when CaitlyGen is installed from Chrome, links to `caitlygen.getojaa.com` (including Umi's) open
  in the CaitlyGen app. Otherwise they open in the browser.
- **iPhone and iPad:** Apple doesn't let an installed web app open links from another app, so CaitlyGen always
  opens in Safari. Neither side can change this.

---

## Part 2 — Deep links (needed now, used by the MCP flow later)

1. **Start a project from Umi:** `https://caitlygen.getojaa.com/new?idea=<url-encoded text>&from=umi`
   - Opens a new project with the idea filled in, ready for her to continue.
   - Optional: `&title=`, `&aspect=9:16|4:5|1:1`, `&duration=<seconds>`, `&product=`.
   - Treat every value as untrusted text: show it, never run it.

2. **Send a finished piece back to Umi:** a **"Send to Umi"** button on a finished asset opens
   `<portfolio-site>/admin/chat?from=caitlygen&asset=<asset_id>`. Umi then offers to put it on her portfolio,
   using the MCP `get_asset` tool to fetch it (Part 3).
   - `<portfolio-site>` is the portfolio's own address, e.g. her Vercel domain or custom domain. Make it a
     setting in CaitlyGen.

---

## Part 3 — The MCP server CaitlyGen should build

A **remote MCP server** that Umi connects to.

- **Transport:** Streamable HTTP, at `https://caitlygen.getojaa.com/mcp`.
- **Auth:** a Bearer token (`Authorization: Bearer <token>`). Caitly generates it in CaitlyGen's settings,
  and it's scoped to her account only. OAuth can come later.
- **Errors:** return MCP tool errors with plain, human-readable messages. Umi shows them to Caitly.
- **Long jobs:** never block. `start_render` returns at once; Umi checks back with `get_project`.

### Tools

| Tool             | Input                                                                                                                                      | Output                                                                                                 |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------ |
| `create_project` | `title`, `idea`, optional `product`, `platform` (`tiktok`/`instagram`/`youtube_shorts`), `aspect` (`9:16`/`4:5`/`1:1`), `duration_seconds` | `project_id`, `status`, `url` (opens it in CaitlyGen)                                                  |
| `list_projects`  | optional `status`, `limit`                                                                                                                 | `[{ project_id, title, status, updated_at, url }]`                                                     |
| `get_project`    | `project_id`                                                                                                                               | `{ project_id, title, idea, status: draft/scripting/rendering/ready/failed, script, assets: [asset] }` |
| `write_script`   | `project_id`, optional `instructions`                                                                                                      | `{ script, hooks: [string] }`                                                                          |
| `start_render`   | `project_id`                                                                                                                               | `{ status, eta_seconds }`                                                                              |
| `list_assets`    | `project_id`                                                                                                                               | `[asset]`                                                                                              |
| `get_asset`      | `asset_id`                                                                                                                                 | `asset` plus `download_url`                                                                            |

**An `asset`:**

```json
{
  "asset_id": "…",
  "project_id": "…",
  "kind": "video",
  "title": "Lumière Glow",
  "hook": "I stopped using foundation.",
  "caption": "…",
  "alt": "A woman applies a drop of serum in soft window light",
  "url": "https://caitlygen.getojaa.com/…",
  "download_url": "https://…",
  "poster_url": "https://…",
  "mime_type": "video/mp4",
  "width": 1080,
  "height": 1920,
  "duration_seconds": 20,
  "bytes": 12345678
}
```

**Requirements for `download_url` and `poster_url`** (Umi copies the files into the portfolio's storage):

- Fetchable directly, with no login cookie. A signed URL valid for at least 15 minutes is fine.
- **Videos:** MP4 (H.264) or WebM, at most **80 MB**. Vertical 9:16 suits the portfolio's phones.
- **Images and posters:** JPG, PNG or WebP, at most **10 MB**. A poster frame is needed for every video.

---

## Part 4 — Umi's side (what's built, and what I'll add when the MCP server is ready)

**Built now:**

- **The Umi app:** `<portfolio-site>/chat`, which redirects to `/admin/chat`.
  - Installable: manifest `/umi.webmanifest`, app id `/admin/chat`, scope `/`.
  - Signed-in only.
  - Keeps chat history.
  - **Tools:** My Portfolio (the admin, in the same app window) and CaitlyGen (opens the link above).
- **The AI order:** Claude (Opus 5.5) while credits last → Gemini → Groq → OpenRouter → Umi's own memory.
  - Every Claude answer is saved.
  - The free models are shown Claude's best past answers as examples.
- **Umi knows** that CaitlyGen is her AI UGC studio. For now it helps plan and write for it, and never pretends
  to have used it.

**To add once CaitlyGen's MCP server exists** (send me the MCP URL and token):

- **Settings:** `CAITLYGEN_MCP_URL` and `CAITLYGEN_MCP_TOKEN` in Vercel.
- **While Claude is active:** Umi connects through Claude's MCP connector, so Claude can call CaitlyGen's tools
  directly (create a project, write a script, check a render).
- **After the credits end:** the free models don't speak MCP, so Umi will call the same tools itself and give
  them the results. The same features keep working.
- **"Put it on my portfolio":** from an asset, either from `?from=caitlygen&asset=` or from a chat, Umi:
  - copies the video and poster into the portfolio's storage
  - creates a Screening Room piece with its title, hook and alt text
  - offers it as a card with **Apply** and **Undo**, like every other change Umi makes
- **"Open in CaitlyGen" from a chat:** the `/new?idea=` deep link, so an idea discussed with Umi starts
  there in one tap.
