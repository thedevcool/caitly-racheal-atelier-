import { auth } from "@/auth";
import { AUDIO, MAX_AUDIO, transcribe } from "@/lib/umiVoice";

/** She talked to Umi: write down what she said. Signed-in only; nothing is stored. */
export async function POST(request: Request) {
  if (!(await auth())?.user) return Response.json({ error: "Not signed in" }, { status: 401 });
  let audio: FormDataEntryValue | null = null;
  try {
    audio = (await request.formData()).get("audio");
  } catch {}
  if (!(audio instanceof Blob) || !audio.size)
    return Response.json({ error: "No recording" }, { status: 400 });
  if (audio.size > MAX_AUDIO || !AUDIO.test(audio.type || "audio/webm"))
    return Response.json({ error: "That recording is too long." }, { status: 413 });
  const text = await transcribe(audio);
  return text ? Response.json({ text }) : Response.json({ error: "Couldn’t hear that" }, { status: 422 });
}
