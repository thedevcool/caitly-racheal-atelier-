import "server-only";

/**
 * Umi's ears and voice (server only). Both are free and optional:
 *
 * Hearing (speech → text), tried in turn:
 * - Groq's Whisper (GROQ_API_KEY): fast and accurate, any accent.
 * - Gemini (GEMINI_API_KEY): listens to the recording and writes it down.
 * Without either, the app uses the phone's own speech recognition, where it has one.
 *
 * Speaking (text → voice):
 * - Gemini's text-to-speech (GEMINI_API_KEY) in a calm, soft voice
 *   (GEMINI_TTS_VOICE, default "Achernar"; GEMINI_TTS_MODEL optional).
 * Without it (or over its free limit), the phone's own voice speaks, slowly and softly.
 *
 * Recordings are only sent to be written down; nothing is stored.
 */

const GROQ = "https://api.groq.com/openai/v1";
const GEMINI = "https://generativelanguage.googleapis.com/v1beta";
const key = (name: string) => process.env[name]?.trim() || "";

export const canHear = () => !!(key("GROQ_API_KEY") || key("GEMINI_API_KEY"));
export const canSpeak = () => !!key("GEMINI_API_KEY");

/** Audio types the recorders on phones and computers produce */
export const AUDIO = /^audio\/(webm|ogg|mp4|mpeg|mp3|m4a|x-m4a|wav|aac|flac)(;.*)?$/;
export const MAX_AUDIO = 4_000_000;

const ext = (type: string) =>
  ({
    webm: "webm",
    ogg: "ogg",
    mp4: "m4a",
    "x-m4a": "m4a",
    m4a: "m4a",
    mpeg: "mp3",
    mp3: "mp3",
    wav: "wav",
    aac: "m4a",
    flac: "flac",
  })[type.replace(/^audio\//, "").split(";")[0]] ?? "webm";

/** What she said, or null when nobody could hear it. */
export async function transcribe(audio: Blob): Promise<string | null> {
  const type = audio.type || "audio/webm";
  if (key("GROQ_API_KEY")) {
    try {
      const form = new FormData();
      form.append("file", new File([audio], `voice.${ext(type)}`, { type: type.split(";")[0] }));
      form.append("model", key("GROQ_STT_MODEL") || "whisper-large-v3-turbo");
      form.append("response_format", "json");
      form.append("temperature", "0");
      form.append("prompt", "Caitly Racheal Atelier, Umi, CaitlyGen, UGC, Etsy, Oméa.");
      const r = await fetch(`${GROQ}/audio/transcriptions`, {
        method: "POST",
        headers: { authorization: `Bearer ${key("GROQ_API_KEY")}` },
        body: form,
        signal: AbortSignal.timeout(30000),
      });
      if (r.ok) {
        const text = ((await r.json()) as { text?: string }).text?.trim();
        if (text) return text;
      } else console.warn(`Umi: Groq couldn't hear (${r.status})`);
    } catch {
      console.warn("Umi: Groq couldn't hear");
    }
  }
  if (key("GEMINI_API_KEY")) {
    try {
      const data = Buffer.from(await audio.arrayBuffer()).toString("base64");
      const r = await fetch(
        `${GEMINI}/models/${key("GEMINI_MODEL") || "gemini-flash-latest"}:generateContent`,
        {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key("GEMINI_API_KEY") },
          body: JSON.stringify({
            contents: [
              {
                parts: [
                  { inline_data: { mime_type: type.split(";")[0], data } },
                  {
                    text: "Write down exactly what is said in this recording, in the language spoken. Reply with only the words. If nothing is said, reply with nothing.",
                  },
                ],
              },
            ],
            generationConfig: { temperature: 0 },
          }),
          signal: AbortSignal.timeout(30000),
        },
      );
      if (r.ok) {
        const j = (await r.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
        const text = j.candidates?.[0]?.content?.parts
          ?.map((p) => p.text ?? "")
          .join("")
          .trim();
        if (text) return text;
      } else console.warn(`Umi: Gemini couldn't hear (${r.status})`);
    } catch {
      console.warn("Umi: Gemini couldn't hear");
    }
  }
  return null;
}

/** Text made ready to be read aloud: no markdown, symbols or links */
export function speakable(text: string): string {
  return text
    .replace(/https?:\/\/\S+/g, "")
    .replace(/[*_#`>~]/g, "")
    .replace(/\s*\n+\s*/g, ". ")
    .replace(/\.(\s*\.)+/g, ".")
    .replace(/\s{2,}/g, " ")
    .trim()
    .slice(0, 1500);
}

/** Umi's voice as a WAV file, or null (then the phone's own voice reads it). */
export async function speak(text: string): Promise<Buffer | null> {
  if (!canSpeak()) return null;
  const words = speakable(text);
  if (!words) return null;
  try {
    const r = await fetch(
      `${GEMINI}/models/${key("GEMINI_TTS_MODEL") || "gemini-2.5-flash-preview-tts"}:generateContent`,
      {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key("GEMINI_API_KEY") },
        body: JSON.stringify({
          contents: [
            {
              parts: [
                {
                  text: `Say this in a calm, soothing, warm voice, gently and unhurried, like a kind friend:\n${words}`,
                },
              ],
            },
          ],
          generationConfig: {
            responseModalities: ["AUDIO"],
            speechConfig: {
              voiceConfig: { prebuiltVoiceConfig: { voiceName: key("GEMINI_TTS_VOICE") || "Achernar" } },
            },
          },
        }),
        signal: AbortSignal.timeout(45000),
      },
    );
    if (!r.ok) {
      console.warn(`Umi: Gemini couldn't speak (${r.status})`);
      return null;
    }
    const j = (await r.json()) as {
      candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[];
    };
    const part = j.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!part?.data) return null;
    const pcm = Buffer.from(part.data, "base64");
    if (/wav/.test(part.mimeType ?? "")) return pcm;
    const rate = Number(part.mimeType?.match(/rate=(\d+)/)?.[1]) || 24000;
    return wav(pcm, rate);
  } catch {
    console.warn("Umi: Gemini couldn't speak");
    return null;
  }
}

/** Raw 16-bit mono PCM → a playable WAV file */
export function wav(pcm: Buffer, rate = 24000): Buffer {
  const h = Buffer.alloc(44);
  h.write("RIFF", 0);
  h.writeUInt32LE(36 + pcm.length, 4);
  h.write("WAVE", 8);
  h.write("fmt ", 12);
  h.writeUInt32LE(16, 16);
  h.writeUInt16LE(1, 20); // PCM
  h.writeUInt16LE(1, 22); // mono
  h.writeUInt32LE(rate, 24);
  h.writeUInt32LE(rate * 2, 28);
  h.writeUInt16LE(2, 32);
  h.writeUInt16LE(16, 34);
  h.write("data", 36);
  h.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([h, pcm]);
}
