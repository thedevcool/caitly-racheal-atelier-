import { after } from "next/server";
import { verifyWebhook } from "@/lib/caitlygen";
import { recordEvent } from "@/lib/umiStudio";

export const runtime = "nodejs";
export const maxDuration = 60;

/**
 * CaitlyGen's webhook: the studio tells Umi the moment one of her videos
 * changes. Signed (X-CaitlyGen-Timestamp + X-CaitlyGen-Signature, HMAC-SHA256
 * with CAITLYGEN_WEBHOOK_SECRET); anything unsigned, stale or tampered with is
 * refused. Answers at once, then fetches the details. Retries are harmless:
 * each event is kept once.
 */
export async function POST(request: Request) {
  const body = await request.text();
  if (body.length > 20_000) return new Response(null, { status: 413 });
  const ok = verifyWebhook(
    body,
    request.headers.get("x-caitlygen-timestamp"),
    request.headers.get("x-caitlygen-signature"),
  );
  if (!ok) return Response.json({ error: "Bad signature" }, { status: 401 });
  let event: Record<string, unknown>;
  try {
    event = JSON.parse(body);
  } catch {
    return Response.json({ error: "Bad body" }, { status: 400 });
  }
  after(() => recordEvent(event).catch((e) => console.warn("Umi: CaitlyGen event not kept", e)));
  return Response.json({ ok: true });
}
