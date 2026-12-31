/**
 * Runs the real functions in convex/ on convex-test, in real time, over HTTP.
 * Started by play.mjs. This is a simulator, not a Convex deployment.
 */
// @vitest-environment node
import { createServer } from "node:http";
import { test } from "vitest";
import { ConvexError } from "convex/values";
import { makeFunctionReference } from "convex/server";
import { backend } from "../setup";

test("serve", { timeout: 0 }, async () => {
  const t = backend() as any;
  let queue: Promise<unknown> = Promise.resolve();
  createServer(async (req, res) => {
    res.setHeader("Access-Control-Allow-Origin", "*");
    let raw = "";
    for await (const chunk of req) raw += chunk;
    if (!raw) return void res.end("{}");
    const { type, name, args } = JSON.parse(raw);
    const work = queue.then(() => t[type](makeFunctionReference(name) as any, args));
    queue = work.catch(() => {});
    res.end(JSON.stringify(await work.then(
      (value: unknown) => ({ value: value ?? null }),
      (e: any) => ({ convex: e instanceof ConvexError, error: e instanceof ConvexError ? e.data : String(e) }),
    )));
  }).listen(4310, "127.0.0.1");
  await new Promise(() => {});
});
