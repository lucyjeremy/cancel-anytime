import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { cleanUrl } from "../convex/levels";
import { backend } from "./setup";

type T = ReturnType<typeof backend>;
beforeEach(() => void vi.useFakeTimers());
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

async function solve(t: T, run: Id<"runs">) {
  const doc = (await t.run((ctx) => ctx.db.get(run)))!;
  const gate = doc.gates[doc.step];
  if (gate.kind === "hold") {
    await t.mutation(api.runs.hold, { run, down: true });
    vi.advanceTimersByTime(4100);
  }
  return t.mutation(api.runs.answer, { run, step: doc.step, answer: gate.answer });
}
const settle = async (t: T) => { await t.finishAllScheduledFunctions(vi.runAllTimers); };

describe("a run", () => {
  test("getting every gate right cancels the booked charge", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { level: "flexhaus" });
    let result = "";
    while (result !== "escaped") result = await solve(t, run);
    vi.advanceTimersByTime(120_000);
    await settle(t);
    expect(await t.query(api.runs.get, { run })).toMatchObject({ status: "escaped", step: 6, total: 6, gate: null });
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.map((j) => j.state.kind)).toEqual(["canceled"]);
  });

  test("walking away gets you charged by the server", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { level: "noodle-crate" });
    await settle(t);
    expect((await t.query(api.runs.get, { run }))!.status).toBe("charged");
    const ledger = await t.query(api.office.ledger, {});
    expect(ledger).toMatchObject({ inside: 0, charged: 1, chargedCents: 4999 });
  });

  test("the answer never reaches the client", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { level: "flexhaus" });
    expect(JSON.stringify(await t.query(api.runs.get, { run }))).not.toContain('"answer"');
  });

  test("a wrong answer sends you back one gate with new paperwork", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { level: "noodle-crate" });
    await solve(t, run);
    expect(await t.mutation(api.runs.answer, { run, step: 1, answer: "nope" })).toBe("back");
    expect(await t.query(api.runs.get, { run })).toMatchObject({ step: 0, wrong: 1 });
  });

  test("a double click only counts once", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { level: "noodle-crate" });
    await solve(t, run);
    expect(await t.mutation(api.runs.answer, { run, step: 0, answer: "o0" })).toBe("ignored");
    expect((await t.query(api.runs.get, { run }))!.step).toBe(1);
  });

  test("the server times the hold, not the client", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { level: "flexhaus" });
    while ((await t.query(api.runs.get, { run }))!.gate!.kind !== "hold") await solve(t, run);
    const { step } = (await t.query(api.runs.get, { run }))!;
    const answer = () => t.mutation(api.runs.answer, { run, step, answer: "held" });
    expect(await answer()).toBe("ignored");
    await t.mutation(api.runs.hold, { run, down: true });
    vi.advanceTimersByTime(3000);
    expect(await answer()).toBe("ignored");
    vi.advanceTimersByTime(1100);
    expect(await answer()).toBe("through");
  });

  test("an answer after the deadline is a charge, even before the job fires", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { level: "noodle-crate" });
    vi.setSystemTime(Date.now() + 60_001);
    await t.mutation(api.runs.answer, { run, step: 0, answer: "o0" });
    expect((await t.query(api.runs.get, { run }))!.status).toBe("charged");
  });
});

describe("a race", () => {
  test("same gates for everyone, own run only, no head starts", async () => {
    const t = backend();
    const code = await t.mutation(api.races.open, { level: "flexhaus", key: "a" });
    await t.mutation(api.races.join, { code, key: "b" });
    await t.mutation(api.races.join, { code, key: "b" });
    await expect(t.mutation(api.races.go, { code, key: "b" })).rejects.toThrow("Only the host");
    await t.mutation(api.races.go, { code, key: "a" });
    const a = (await t.query(api.races.get, { code, key: "a" }))!;
    const b = (await t.query(api.races.get, { code, key: "b" }))!;
    const watcher = (await t.query(api.races.get, { code, key: "z" }))!;
    expect(a.racers).toHaveLength(2);
    expect(watcher.run).toBeNull();
    expect(JSON.stringify(a)).not.toContain(b.run!);
    const [ra, rb] = await t.run(async (ctx) => [await ctx.db.get(a.run!), await ctx.db.get(b.run!)]);
    expect(ra!.gates).toEqual(rb!.gates);
    expect(await t.mutation(api.runs.answer, { run: a.run!, step: 0, answer: ra!.gates[0].answer })).toBe("ignored");
    await settle(t);
  });
});

describe("making a level", () => {
  test("from pasted text", async () => {
    const t = backend();
    const slug = await t.mutation(api.levels.fromText, { name: "Gym", text: "To cancel, call us on Tuesday." });
    expect(await t.query(api.levels.get, { slug })).toMatchObject({ name: "Gym", hoops: [{ kind: "phone" }] });
    await expect(t.mutation(api.levels.fromText, { name: "", text: "Hello there, friend." })).rejects.toThrow("cancelling");
  });

  test("from a link, through Firecrawl, then from cache", async () => {
    const t = backend();
    vi.stubEnv("FIRECRAWL_API_KEY", "test");
    const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ success: true, data: { markdown: "To cancel, sign in first.", metadata: { statusCode: 200 } } }));
    vi.stubGlobal("fetch", fetch);
    const slug = await t.action(api.levels.fromUrl, { url: "help.example.com/cancel#top" });
    expect(await t.action(api.levels.fromUrl, { url: "https://help.example.com/cancel" })).toBe(slug);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(JSON.parse(fetch.mock.calls[0][1].body as string).url).toBe("https://help.example.com/cancel");
    expect(await t.query(api.levels.get, { slug })).toMatchObject({ name: "example.com", source: "url" });
  });

  test("works without a key, and says to paste once the daily cap is hit", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY", "");
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => new Response("{}", { status: 429 }));
    vi.stubGlobal("fetch", fetch);
    await expect(backend().action(api.levels.fromUrl, { url: "example.com" })).rejects.toThrow("Paste");
    expect(fetch.mock.calls[0][1].headers).not.toHaveProperty("Authorization");
  });

  test.each(["http://localhost", "http://127.0.0.1", "https://[::1]", "ftp://a.com", "https://a:b@c.com", "https://a.com:8080", "db.internal", "nonsense"])(
    "refuses %s", (url) => expect(() => cleanUrl(url)).toThrow());
});
