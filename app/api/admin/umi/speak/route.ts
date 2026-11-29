import { auth } from "@/auth";
import { speak } from "@/lib/umiVoice";

export const maxDuration = 60;

/** Umi's reply, in her calm voice (WAV). 204: no voice service, the phone's own voice reads it. */
export async function POST(request: Request) {
  if (!(await auth())?.user) return new Response(null, { status: 401 });
  const { text } = (await request.json().catch(() => ({}))) as { text?: unknown };
  if (typeof text !== "string" || !text.trim()) return new Response(null, { status: 400 });
  const audio = await speak(text.slice(0, 2000));
  if (!audio) return new Response(null, { status: 204 });
  return new Response(new Uint8Array(audio), {
    headers: { "content-type": "audio/wav", "cache-control": "no-store" },
  });
}
