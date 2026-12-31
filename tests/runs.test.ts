import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { FEATURED } from "../convex/lib/featured";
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

describe("your account", () => {
  test("remembers what you owe and keeps your name, for run ids you hold", async () => {
    const t = backend();
    const first = await t.mutation(api.runs.start, { level: "flexhaus" });
    await settle(t);
    const second = await t.mutation(api.runs.start, { level: "noodle-crate", again: first });
    const account = await t.query(api.runs.account, { runs: [second, first, "nonsense"] });
    expect(account).toMatchObject({ charges: 1, owedCents: 4999, runs: [{ status: "running" }, { status: "charged" }] });
    expect(account.runs[0].player).toBe(account.runs[1].player);
    await settle(t);
  });
});

describe("the ledger", () => {
  test("counts who is inside, and never repeats a name a visitor typed", async () => {
    const t = backend();
    const level = await t.mutation(api.levels.fromText, { name: "RUDE WORDS", text: "To cancel, call us." });
    const run = await t.mutation(api.runs.start, { level });
    expect((await t.query(api.office.ledger, {})).inside).toBe(1);
    while ((await solve(t, run)) !== "escaped");
    const ledger = await t.query(api.office.ledger, {});
    expect(ledger).toMatchObject({ inside: 0, started: 1, charged: 0, gates: [] });
    expect(ledger.recent[0].level).toBe("a homemade level");
    expect(JSON.stringify(ledger)).not.toContain("RUDE");
  });

  test("clearing scores empties it", async () => {
    const t = backend();
    await t.mutation(api.runs.start, { level: "flexhaus" });
    await settle(t);
    expect(await t.mutation(internal.office.clearScores, {})).toBe("done");
    expect(await t.query(api.office.ledger, {})).toMatchObject({ inside: 0, started: 0, recent: [] });
  });
});

describe("limits", () => {
  test("one address can't use up everyone's starts", async () => {
    const t = backend();
    const from = (ip: string) => t.withRequestMetadata({ ip });
    for (let i = 0; i < 40; i++) await from("1.1.1.1").mutation(api.runs.start, { level: "flexhaus" });
    await expect(from("1.1.1.1").mutation(api.runs.start, { level: "flexhaus" })).rejects.toThrow("swamped");
    await from("2.2.2.2").mutation(api.runs.start, { level: "flexhaus" });
    await settle(t);
  });

  test("oversized keys and links are refused", async () => {
    const t = backend();
    await expect(t.mutation(api.races.open, { level: "flexhaus", key: "x".repeat(65) })).rejects.toThrow("Reload");
    expect(() => cleanUrl("https://a.com/" + "x".repeat(2000))).toThrow();
  });
});

describe("a race", () => {
  test("same gates for everyone, own run only, no head starts, then a rematch", async () => {
    const t = backend();
    const code = await t.mutation(api.races.open, { level: "flexhaus", key: "key-a" });
    await t.mutation(api.races.join, { code, key: "key-b" });
    await t.mutation(api.races.join, { code, key: "key-b" });
    await expect(t.mutation(api.races.go, { code, key: "key-b" })).rejects.toThrow("Only the host");
    await t.mutation(api.races.go, { code, key: "key-a" });
    const a = (await t.query(api.races.mine, { code, key: "key-a" }))!;
    const b = (await t.query(api.races.mine, { code, key: "key-b" }))!;
    expect(await t.query(api.races.mine, { code, key: "watcher" })).toBeNull();
    const board = (await t.query(api.races.board, { code }))!;
    expect(board.racers).toHaveLength(2);
    for (const secret of [a.run!, b.run!, "key-a", "key-b"]) expect(JSON.stringify(board)).not.toContain(secret);
    const [ra, rb] = await t.run(async (ctx) => [await ctx.db.get(a.run!), await ctx.db.get(b.run!)]);
    expect(ra!.gates).toEqual(rb!.gates);
    expect(await t.mutation(api.runs.answer, { run: a.run!, step: 0, answer: ra!.gates[0].answer })).toBe("ignored");

    await t.mutation(api.races.go, { code, key: "key-a" }); // still running: nothing changes
    expect((await t.query(api.races.mine, { code, key: "key-a" }))!.run).toBe(a.run);
    await settle(t);
    await t.mutation(api.races.go, { code, key: "key-a" });
    expect((await t.query(api.races.mine, { code, key: "key-a" }))!.run).not.toBe(a.run);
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

  test("shows hand-picked pages once they are read, and only those", async () => {
    const t = backend();
    vi.stubGlobal("fetch", async () => Response.json({ data: { markdown: "To cancel, call us on Tuesday." } }));
    await t.action(api.levels.fromUrl, { url: "https://example.com/cancel" });
    expect(await t.query(api.levels.featured, {})).toEqual([]);
    await t.action(api.levels.fromUrl, { url: FEATURED[0].url });
    expect(await t.query(api.levels.featured, {})).toMatchObject([{ hoops: 1, quote: "To cancel, call us on Tuesday." }]);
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
