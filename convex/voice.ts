import { v, ConvexError } from "convex/values";
import { action, internalAction, internalMutation, internalQuery, query } from "./_generated/server";
import { internal } from "./_generated/api";
import { judge, QUESTIONS, REPLIES } from "./lib/greg";

/** Six seconds of 16 kHz mono WAV, with room to spare. */
const MAX_BYTES = 220_000;
const WORDS = ["cancel", "cancel my membership", "quit", "leave", "yes", "no", "Greg"];

/** Is there anyone on the line? Without a key, players type to Greg instead. */
export const available = query({ args: {}, handler: async () => !!process.env.ASSEMBLYAI_API_KEY });

/**
 * Hears one answer. The browser sends sound, not words: AssemblyAI transcribes
 * it for this server, and `judge` in lib/greg.ts decides. The recording is not
 * stored, here or in a log.
 */
export const listen = action({
  args: { run: v.id("runs"), step: v.number(), audio: v.bytes() },
  handler: async (ctx, { run, step, audio }): Promise<{ text: string; outcome: string; verdict: string; word: string; reply: string }> => {
    const key = process.env.ASSEMBLYAI_API_KEY;
    if (!key) throw new ConvexError("Greg can't hear you today. Type it instead.");
    const head = new TextDecoder().decode(new Uint8Array(audio, 0, Math.min(4, audio.byteLength)));
    if (audio.byteLength > MAX_BYTES || head !== "RIFF") throw new ConvexError("That recording didn't work. Type it instead.");
    if (!(await ctx.runMutation(internal.runs.pickUp, { run, step }))) {
      return { text: "", outcome: "ignored", verdict: "unclear", word: "", reply: "" };
    }
    const text = await transcribe(new Uint8Array(audio), key);
    return { text, ...(await ctx.runMutation(internal.runs.hear, { run, step, text })) };
  },
});

/** One request, one finished transcript. The framing matches AssemblyAI's own SDK. */
async function transcribe(wav: Uint8Array, key: string): Promise<string> {
  const edge = "cancel-anytime-7f3a9c1e5b";
  const encode = (text: string) => new TextEncoder().encode(text);
  const config = JSON.stringify({ keyterms_prompt: WORDS });
  const body = new Blob([
    encode(
      `--${edge}\r\nContent-Disposition: form-data; name="config"\r\nContent-Type: application/json\r\n\r\n${config}\r\n` +
        `--${edge}\r\nContent-Disposition: form-data; name="audio"; filename="call.wav"\r\nContent-Type: audio/wav\r\n\r\n`,
    ),
    wav as Uint8Array<ArrayBuffer>,
    encode(`\r\n--${edge}--\r\n`),
  ]);
  const started = Date.now();
  const response = await fetch("https://sync.assemblyai.com/v1/transcribe/live", {
    method: "POST",
    headers: {
      Authorization: key,
      "X-AAI-Model": "universal-3-5-pro",
      "Content-Type": `multipart/form-data; boundary=${edge}`,
    },
    body: await body.arrayBuffer(),
    signal: AbortSignal.timeout(8_000),
  }).catch(() => null);
  const result = response?.ok ? await response.json().catch(() => null) : null;
  if (typeof result?.text !== "string") {
    console.error("assemblyai could not transcribe", { http: response?.status ?? "no reply", ms: Date.now() - started });
    throw new ConvexError("The line dropped. Type it instead.");
  }
  console.log("assemblyai", { ms: Date.now() - started, audio: result.audio_duration_ms });
  // A half-heard "yes" from across the room shouldn't renew anyone. Leave it out.
  const words: { text: string; confidence: number }[] = Array.isArray(result.words) ? result.words : [];
  const doubtful = words.filter((w) => judge(w.text).verdict === "yes" && w.confidence < 0.8);
  return doubtful.reduce((text, w) => text.replace(w.text, "…"), result.text as string);
}

/** Where to play each of Greg's lines from. Empty until `npm run record-greg`. */
export const clips = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("clips").take(60);
    return Promise.all(rows.map(async ({ text, file }) => ({ text, url: await ctx.storage.getUrl(file) })));
  },
});

export const missing = internalQuery({
  args: {},
  handler: async (ctx) => {
    const have = new Set((await ctx.db.query("clips").take(60)).map((row) => row.text));
    return [...QUESTIONS, ...Object.values(REPLIES).flat()].filter((line) => !have.has(line));
  },
});

export const keep = internalMutation({
  args: { text: v.string(), file: v.id("_storage") },
  handler: async (ctx, args) => void (await ctx.db.insert("clips", args)),
});

/** Speaks Greg's lines once and keeps them, so no player pays or waits for it. Run by hand. */
export const recordGreg = internalAction({
  args: {},
  handler: async (ctx): Promise<number> => {
    const key = process.env.ASSEMBLYAI_API_KEY;
    if (!key) throw new Error("Set ASSEMBLYAI_API_KEY first.");
    const lines = await ctx.runQuery(internal.voice.missing, {});
    for (const text of lines) {
      const response = await fetch("https://tts.us.assemblyai.com/v1/speech", {
        method: "POST",
        headers: { Authorization: key, "Content-Type": "application/json" },
        body: JSON.stringify({ text, voice_id: "aai-montgomery", encoding: "mp3" }),
      });
      if (!response.ok) throw new Error(`Speech failed with ${response.status}: ${(await response.text()).slice(0, 200)}`);
      const file = await ctx.storage.store(new Blob([await response.arrayBuffer()], { type: "audio/mpeg" }));
      await ctx.runMutation(internal.voice.keep, { text, file });
    }
    return lines.length;
  },
});
