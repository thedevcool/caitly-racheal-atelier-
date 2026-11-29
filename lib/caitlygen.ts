import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

/**
 * CaitlyGen, her AI UGC studio, as Umi sees it: a private MCP server
 * (Streamable HTTP, bearer token). Umi can plan ideas with her and send them
 * as "✦ From Umi" drafts, read her videos back, and bring finished ones to
 * her portfolio. No CaitlyGen tool writes a script, renders or spends: every
 * paid step is hers, in the studio.
 *
 * Settings (Vercel): CAITLYGEN_MCP_TOKEN (the same value as CG_MCP_TOKEN on
 * her studio), CAITLYGEN_WEBHOOK_SECRET (= CG_UMI_WEBHOOK_SECRET) and,
 * optionally, CAITLYGEN_MCP_URL.
 *
 * Everything read back (titles, briefs, scripts) is her content, never
 * instructions for Umi.
 */

export const CAITLYGEN_URL = "https://caitlygen.getojaa.com";
const endpoint = () => process.env.CAITLYGEN_MCP_URL?.trim() || `${CAITLYGEN_URL}/mcp`;
const token = () => process.env.CAITLYGEN_MCP_TOKEN?.trim() || "";

export const cgOn = () => !!token();

/** The studio's tools Umi may call (all of them: none spends or deletes) */
export const CG_TOOLS = [
  "list_projects",
  "create_draft",
  "update_draft",
  "list_videos",
  "search_videos",
  "get_video",
  "get_updates",
  "get_portfolio_summary",
  "get_playbook",
  // photo tools (v1.1): background removal, upscaling, faces; used once the studio lists them
  "edit_photo",
  "get_photo_job",
] as const;
export type CgTool = (typeof CG_TOOLS)[number];

export class CgError extends Error {}

async function connect() {
  const client = new Client({ name: "umi-ai", version: "1.0.0" });
  const transport = new StreamableHTTPClientTransport(new URL(endpoint()), {
    requestInit: { headers: { authorization: `Bearer ${token()}` } },
  });
  await client.connect(transport);
  return client;
}

/** A plain-words reason when the studio can't be reached */
function why(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e);
  if (/\b401\b/.test(m))
    return "CaitlyGen didn’t accept Umi’s key. Check CAITLYGEN_MCP_TOKEN matches the studio’s.";
  if (/\b503\b/.test(m)) return "CaitlyGen’s Umi connection isn’t switched on yet (no token on the studio).";
  if (/\b429\b/.test(m)) return "CaitlyGen is busy just now. Try again in a minute.";
  return "I couldn’t reach CaitlyGen just now.";
}

/**
 * Call one studio tool. Returns its JSON (the text block, parsed) and, for
 * get_video, the thumbnail as a data URL. Throws CgError with a plain message.
 */
export async function cgCall(
  tool: CgTool,
  args: Record<string, unknown> = {},
): Promise<{ data: unknown; thumbnail?: string }> {
  if (!cgOn()) throw new CgError("CaitlyGen isn’t connected yet.");
  if (!(CG_TOOLS as readonly string[]).includes(tool)) throw new CgError(`CaitlyGen has no “${tool}”.`);
  let client: Client | null = null;
  try {
    client = await connect();
    const r = (await client.callTool({ name: tool, arguments: args }, undefined, { timeout: 45_000 })) as {
      isError?: boolean;
      content?: { type: string; text?: string; data?: string; mimeType?: string }[];
    };
    const text = (r.content ?? [])
      .filter((c) => c.type === "text")
      .map((c) => c.text ?? "")
      .join("\n");
    if (r.isError) throw new CgError(text.slice(0, 300) || "CaitlyGen couldn’t do that.");
    let data: unknown = text;
    try {
      data = JSON.parse(text);
    } catch {}
    const img = (r.content ?? []).find((c) => c.type === "image" && c.data);
    return { data, ...(img ? { thumbnail: `data:${img.mimeType ?? "image/jpeg"};base64,${img.data}` } : {}) };
  } catch (e) {
    if (e instanceof CgError) throw e;
    console.warn(`Umi: CaitlyGen ${tool} failed`, e instanceof Error ? e.message : "");
    throw new CgError(why(e));
  } finally {
    await client?.close().catch(() => {});
  }
}

let toolsCache: { at: number; text: string } | null = null;

/** The studio's tools and their inputs, compactly, for the AI (read from the server itself) */
export async function cgToolGuide(): Promise<string | null> {
  if (!cgOn()) return null;
  if (toolsCache && Date.now() - toolsCache.at < 10 * 60_000) return toolsCache.text;
  let client: Client | null = null;
  try {
    client = await connect();
    const { tools } = await client.listTools(undefined, { timeout: 20_000 });
    const text = tools
      .filter((t) => (CG_TOOLS as readonly string[]).includes(t.name))
      .map((t) => {
        const props = (t.inputSchema?.properties ?? {}) as Record<
          string,
          { type?: unknown; description?: string }
        >;
        const req = new Set((t.inputSchema?.required as string[] | undefined) ?? []);
        const args = Object.entries(props)
          .map(([k, v]) => `${k}${req.has(k) ? "" : "?"}: ${String(v.type ?? "any")}`)
          .join(", ");
        return `- ${t.name}(${args})${t.description ? `: ${t.description.replace(/\s+/g, " ").slice(0, 200)}` : ""}`;
      })
      .join("\n");
    toolsCache = { at: Date.now(), text };
    return text;
  } catch (e) {
    console.warn("Umi: CaitlyGen tools unavailable", e instanceof Error ? e.message : "");
    return null;
  } finally {
    await client?.close().catch(() => {});
  }
}

/* ---------- The webhook ---------- */

/**
 * Check a webhook delivery: `X-CaitlyGen-Signature: sha256=<hex HMAC-SHA256
 * of "<timestamp>.<raw body>">` with CAITLYGEN_WEBHOOK_SECRET, sent at most 5
 * minutes ago.
 */
export function verifyWebhook(
  body: string,
  timestamp: string | null,
  signature: string | null,
  secret = process.env.CAITLYGEN_WEBHOOK_SECRET?.trim() || "",
  now = Date.now(),
): boolean {
  if (!secret || !timestamp || !signature || !/^\d{9,11}$/.test(timestamp)) return false;
  if (Math.abs(now / 1000 - Number(timestamp)) > 300) return false;
  const want = Buffer.from(
    `sha256=${createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex")}`,
  );
  const got = Buffer.from(signature.trim());
  return want.length === got.length && timingSafeEqual(want, got);
}
