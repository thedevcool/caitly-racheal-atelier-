import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { CG_FALLBACK_GUIDE, cgOn, cgProblem, cgToolGuide } from "./caitlygen";
import { db } from "./db";
import { providers } from "./umiAi";
import { CLAUDE_MODEL, claudeOn } from "./umiClaude";
import { freeImageModels, geminiEditOn } from "./umiImage";

/**
 * "Check Umi's helpers": a quick look at every service Umi relies on, with
 * the real reason when one isn't working. Free checks only (lists and key
 * checks, never a paid request).
 */
export type Check = { name: string; ok: boolean | null; detail: string };

const timed = async (url: string, init: RequestInit = {}) =>
  fetch(url, { ...init, signal: AbortSignal.timeout(12_000), cache: "no-store" });

async function claude(): Promise<Check> {
  if (!claudeOn()) return { name: "Claude", ok: null, detail: "not set up (ANTHROPIC_API_KEY)" };
  try {
    await new Anthropic({ maxRetries: 0, timeout: 12_000 }).models.retrieve(CLAUDE_MODEL);
    return { name: "Claude", ok: true, detail: `ready (${CLAUDE_MODEL})` };
  } catch (e) {
    const status = e instanceof Anthropic.APIError ? e.status : undefined;
    return {
      name: "Claude",
      ok: false,
      detail: status === 401 ? "the key was refused" : status ? `answered ${status}` : "unreachable",
    };
  }
}

async function freeAi(): Promise<Check[]> {
  return Promise.all(
    providers().map(async (p): Promise<Check> => {
      try {
        const r = await timed(`${p.base}/models`, { headers: { authorization: `Bearer ${p.key}` } });
        return {
          name: p.id[0].toUpperCase() + p.id.slice(1),
          ok: r.ok,
          detail: r.ok ? "ready" : `answered ${r.status}`,
        };
      } catch {
        return { name: p.id, ok: false, detail: "unreachable" };
      }
    }),
  );
}

async function pictures(): Promise<Check[]> {
  const out: Check[] = [];
  const account = process.env.CLOUDFLARE_ACCOUNT_ID?.trim();
  const token = process.env.CLOUDFLARE_API_TOKEN?.trim();
  if (!account || !token) out.push({ name: "Cloudflare pictures", ok: null, detail: "not set up" });
  else {
    try {
      const auth = { headers: { authorization: `Bearer ${token}` } };
      let r = await timed(`https://api.cloudflare.com/client/v4/accounts/${account}/tokens/verify`, auth);
      if (!r.ok) r = await timed("https://api.cloudflare.com/client/v4/user/tokens/verify", auth);
      const j = (await r.json().catch(() => ({}))) as { result?: { status?: string } };
      out.push({
        name: "Cloudflare pictures",
        ok: r.ok && j.result?.status === "active",
        detail: r.ok
          ? `token ${j.result?.status ?? "unknown"}`
          : `token refused (${r.status}): check the token and account ID`,
      });
    } catch {
      out.push({ name: "Cloudflare pictures", ok: false, detail: "unreachable" });
    }
  }
  const key = process.env.OPENROUTER_API_KEY?.trim();
  if (key) {
    const ids = await freeImageModels(key);
    out.push({
      name: "OpenRouter pictures",
      ok: ids.length > 0,
      detail: ids.length
        ? `${ids.length} free picture model(s): ${ids.join(", ")}`
        : "no free picture model right now",
    });
  }
  // her, in new pictures (from her own photos)
  const edit = key ? (await import("./umiImage")).freeEditModels(key) : Promise.resolve([] as string[]);
  const editIds = await edit;
  out.push({
    name: "Editing pictures & you in new ones",
    ok: geminiEditOn() || editIds.length > 0 ? true : null,
    detail: geminiEditOn()
      ? "Gemini photo model on (best likeness, about $0.04 a picture)"
      : editIds.length
        ? `free: ${editIds.join(", ")} (Gemini’s photo model is off)`
        : "free options only (Pollinations Kontext); turn on Gemini’s photo model for clean text and likeness",
  });
  if (process.env.POLLINATIONS?.trim().toLowerCase() === "off")
    out.push({ name: "Pollinations pictures", ok: null, detail: "turned off" });
  else {
    try {
      const r = await timed("https://image.pollinations.ai/models");
      out.push({
        name: "Pollinations pictures",
        ok: r.ok,
        detail: r.ok ? "reachable" : `answered ${r.status}`,
      });
    } catch {
      out.push({ name: "Pollinations pictures", ok: false, detail: "unreachable" });
    }
  }
  return out;
}

async function studio(): Promise<Check> {
  if (!cgOn()) return { name: "CaitlyGen", ok: null, detail: "not connected (CAITLYGEN_MCP_TOKEN)" };
  const tools = await cgToolGuide();
  if (!tools || tools === CG_FALLBACK_GUIDE)
    return {
      name: "CaitlyGen",
      ok: false,
      detail: cgProblem() ?? "couldn't connect (check the token, or the studio is down)",
    };
  const n = tools.split("\n").filter(Boolean).length;
  return {
    name: "CaitlyGen",
    ok: true,
    detail: `connected, ${n} tools${/edit_photo/.test(tools) ? " (photo tools included)" : ""}`,
  };
}

export async function checkHelpers(): Promise<Check[]> {
  const [c, free, pics, cg, subs] = await Promise.all([
    claude(),
    freeAi(),
    pictures(),
    studio(),
    db.umiPush.count().catch(() => 0),
  ]);
  return [
    c,
    ...free,
    ...pics,
    cg,
    {
      name: "Notifications",
      ok: subs > 0 ? true : null,
      detail: subs ? `on for ${subs} device(s)` : "off (Tools → Notifications)",
    },
  ];
}
