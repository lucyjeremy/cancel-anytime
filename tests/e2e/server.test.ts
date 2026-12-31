/**
 * Runs the real functions in convex/ on convex-test, in real time, over HTTP.
 * Started by play.mjs. This is a simulator, not a Convex deployment.
 */
// @vitest-environment node
import { createServer } from "node:http";
import { test } from "vitest";
import { convexToJson, ConvexError, jsonToConvex } from "convex/values";
import { makeFunctionReference } from "convex/server";
import { backend } from "../setup";

/** Stands in for AssemblyAI: checks it was sent real 16 kHz speech-length WAV, then plays a caller. */
const LINES = ["Yes, I want to cancel.", "Cancel my membership."];
let calls = 0;
const real = globalThis.fetch;
process.env.ASSEMBLYAI_API_KEY = "simulator";
globalThis.fetch = async (url, init) => {
  if (!String(url).startsWith("https://sync.assemblyai.com/")) return real(url, init);
  const body = Buffer.from(init!.body as ArrayBuffer);
  const wav = body.subarray(body.indexOf("RIFF"));
  const seconds = wav.readUInt32LE(40) / 32_000;
  // The browser's pretend microphone beeps now and then, so listen to all of it, not just the start.
  let peak = 0;
  for (let at = 44; at + 1 < wav.length; at += 2) peak = Math.max(peak, Math.abs(wav.readInt16LE(at)));
  if (wav.readUInt32LE(24) !== 16_000 || seconds < 0.5 || seconds > 5.1 || peak < 50) return new Response("bad audio", { status: 400 });
  const text = LINES[calls++ % LINES.length];
  return Response.json({ text, words: text.split(" ").map((w) => ({ text: w, confidence: 0.97 })), audio_duration_ms: seconds * 1000 });
};

test("serve", { timeout: 0 }, async () => {
  const t = backend() as any;
  let queue: Promise<unknown> = Promise.resolve();
  createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    let raw = "";
    for await (const chunk of req) raw += chunk;
    if (!raw) return void res.end("{}");
    const { type, name, args } = JSON.parse(raw);
    const work = queue.then(() => t[type](makeFunctionReference(name) as any, jsonToConvex(args)));
    queue = work.catch(() => {});
    res.end(JSON.stringify(await work.then(
      (value: unknown) => ({ value: convexToJson((value ?? null) as any) }),
      (e: any) => ({ convex: e instanceof ConvexError, error: e instanceof ConvexError ? e.data : String(e) }),
    )));
  }).listen(4310, "127.0.0.1");
  await new Promise(() => {});
});
