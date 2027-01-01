import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { api, internal } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { isPushService } from "../convex/bells";
import { FEATURED } from "../convex/lib/featured";
import { cleanUrl } from "../convex/levels";
import { backend } from "./setup";

const push = vi.hoisted(() => vi.fn());
vi.mock("web-push", () => ({ sendNotification: push }));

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
  if (gate.kind === "call") return (await t.mutation(api.runs.say, { run, step: doc.step, text: "Cancel my membership" })).outcome;
  return t.mutation(api.runs.answer, { run, step: doc.step, answer: gate.answer });
}
const settle = async (t: T) => { await t.finishAllScheduledFunctions(vi.runAllTimers); };

describe("a run", () => {
  test("getting every gate right cancels the booked charge", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { quick: true, level: "flexhaus" });
    let result = "";
    while (result !== "escaped") result = await solve(t, run);
    vi.advanceTimersByTime(120_000);
    await settle(t);
    expect(await t.query(api.runs.get, { run })).toMatchObject({ status: "escaped", step: 7, total: 7, gate: null });
    const jobs = await t.run((ctx) => ctx.db.system.query("_scheduled_functions").collect());
    expect(jobs.map((j) => j.state.kind)).toEqual(["canceled"]);
  });

  test("walking away gets you charged by the server", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { quick: true, level: "noodle-crate" });
    await settle(t);
    expect((await t.query(api.runs.get, { run }))!.status).toBe("charged");
    const ledger = await t.query(api.office.ledger, {});
    expect(ledger).toMatchObject({ inside: 0, charged: 1, chargedCents: 4999 });
  });

  test("the answer never reaches the client", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { quick: true, level: "flexhaus" });
    expect(JSON.stringify(await t.query(api.runs.get, { run }))).not.toContain('"answer"');
  });

  test("a wrong answer sends you back one gate with new paperwork", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { quick: true, level: "noodle-crate" });
    await solve(t, run);
    expect(await t.mutation(api.runs.answer, { run, step: 1, answer: "nope" })).toBe("back");
    expect(await t.query(api.runs.get, { run })).toMatchObject({ step: 0, wrong: 1 });
  });

  test("a double click only counts once", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { quick: true, level: "noodle-crate" });
    await solve(t, run);
    expect(await t.mutation(api.runs.answer, { run, step: 0, answer: "o0" })).toBe("ignored");
    expect((await t.query(api.runs.get, { run }))!.step).toBe(1);
  });

  test("the server times the hold, not the client", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { quick: true, level: "flexhaus" });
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
    const run = await t.mutation(api.runs.start, { quick: true, level: "noodle-crate" });
    vi.setSystemTime(Date.now() + 60_001);
    await t.mutation(api.runs.answer, { run, step: 0, answer: "o0" });
    expect((await t.query(api.runs.get, { run }))!.status).toBe("charged");
  });
});

describe("the call", () => {
  async function call(t: T) {
    const run = await t.mutation(api.runs.start, { quick: true, level: "flexhaus" });
    await solve(t, run);
    expect((await t.query(api.runs.get, { run }))!.gate!.kind).toBe("call");
    const say = (text: string, step = 1) => t.mutation(api.runs.say, { run, step, text });
    return { run, say, step: async () => (await t.query(api.runs.get, { run }))!.step };
  }

  test("“yes” renews you, even when you're cancelling", async () => {
    const { say, step } = await call(backend());
    expect(await say("Yes, I want to cancel")).toMatchObject({ outcome: "back", verdict: "yes", word: "yes" });
    expect(await step()).toBe(0);
  });

  test("anything unclear keeps you on the line, and cancelling gets you off it", async () => {
    const { say, step } = await call(backend());
    expect((await say("hello?")).outcome).toBe("ignored");
    expect(await step()).toBe(1);
    expect((await say("Cancel it")).outcome).toBe("through");
  });

  test("the ordinary answer route can't skip Greg", async () => {
    const t = backend();
    const { run, step } = await call(t);
    expect(await t.mutation(api.runs.answer, { run, step: 1, answer: "said" })).toBe("ignored");
    expect(await step()).toBe(1);
  });

  const wav = () => {
    const bytes = new Uint8Array(400);
    bytes.set(new TextEncoder().encode("RIFF"));
    return bytes.buffer;
  };

  test("a recording is transcribed by AssemblyAI and judged here", async () => {
    vi.stubEnv("ASSEMBLYAI_API_KEY", "key");
    const t = backend();
    const { run, step } = await call(t);
    const fetch = vi.fn(async (_url: string, _init: RequestInit) =>
      Response.json({ text: "Yes, cancel it.", words: [{ text: "Yes,", confidence: 0.98 }], audio_duration_ms: 900 }));
    vi.stubGlobal("fetch", fetch);
    expect(await t.action(api.voice.listen, { run, step: 1, audio: wav() })).toMatchObject({ text: "Yes, cancel it.", outcome: "back", word: "yes" });
    expect(fetch.mock.calls[0][0]).toBe("https://sync.assemblyai.com/v1/transcribe/live");
    expect(await step()).toBe(0);
    // Off the call now, so nothing more is sent or paid for.
    await t.action(api.voice.listen, { run, step: 1, audio: wav() });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  test("a doubtful yes from across the room doesn't count", async () => {
    vi.stubEnv("ASSEMBLYAI_API_KEY", "key");
    const t = backend();
    const { run } = await call(t);
    vi.stubGlobal("fetch", async () => Response.json({ text: "Yeah cancel", words: [{ text: "Yeah", confidence: 0.4 }, { text: "cancel", confidence: 0.9 }] }));
    expect((await t.action(api.voice.listen, { run, step: 1, audio: wav() })).outcome).toBe("through");
  });

  test("no key, a bad file, or a dead line all send you to the keyboard", async () => {
    const t = backend();
    const { run, step } = await call(t);
    const listen = (audio: ArrayBuffer) => t.action(api.voice.listen, { run, step: 1, audio });
    vi.stubEnv("ASSEMBLYAI_API_KEY", "");
    await expect(listen(wav())).rejects.toThrow("Type it");
    vi.stubEnv("ASSEMBLYAI_API_KEY", "key");
    await expect(listen(new ArrayBuffer(400))).rejects.toThrow("Type it");
    vi.stubGlobal("fetch", async () => new Response("", { status: 503 }));
    await expect(listen(wav())).rejects.toThrow("Type it");
    expect(await step()).toBe(1);
  });
});

describe("proving it", () => {
  const bell = { endpoint: "https://fcm.googleapis.com/fcm/send/abc", p256dh: "B".repeat(87), auth: "A".repeat(22) };
  beforeEach(() => {
    push.mockReset().mockResolvedValue({});
    vi.stubEnv("VAPID_PUBLIC_KEY", "public");
    vi.stubEnv("VAPID_PRIVATE_KEY", "private");
    vi.stubEnv("CONVEX_SITE_URL", "https://example.com");
  });
  const bells = (t: T) => t.run((ctx) => ctx.db.query("bells").collect());

  test("a charged run rings once, then forgets the address", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { quick: true, level: "flexhaus" });
    expect(await t.mutation(api.bells.hang, { run, ...bell })).toBe(true);
    expect(await t.mutation(api.bells.hang, { run, ...bell })).toBe(true);
    await settle(t);
    expect(push).toHaveBeenCalledTimes(1);
    expect(JSON.parse(push.mock.calls[0][1])).toMatchObject({ run, level: "Flexhaus Gym" });
    const row = () => t.run((ctx) => ctx.db.get(run));
    expect((await row())!.billSentAt).toBeDefined();
    expect((await row())!.billShownAt).toBeUndefined();
    await t.mutation(api.bells.shown, { run });
    expect((await row())!.billShownAt).toBeDefined();
    expect(await bells(t)).toEqual([]);
  });

  test("getting out takes the bell down without ringing it", async () => {
    const t = backend();
    const run = await t.mutation(api.runs.start, { quick: true, level: "flexhaus" });
    await t.mutation(api.bells.hang, { run, ...bell });
    while ((await solve(t, run)) !== "escaped");
    await settle(t);
    expect(push).not.toHaveBeenCalled();
    await t.mutation(api.bells.shown, { run });
    expect((await t.run((ctx) => ctx.db.get(run)))!.billShownAt).toBeUndefined();
    expect(await bells(t)).toEqual([]);
  });

  test("a failed notification doesn't touch the run", async () => {
    push.mockRejectedValue(Object.assign(new Error(), { statusCode: 410 }));
    const t = backend();
    const run = await t.mutation(api.runs.start, { quick: true, level: "flexhaus" });
    await t.mutation(api.bells.hang, { run, ...bell });
    await settle(t);
    expect((await t.query(api.runs.get, { run }))!.status).toBe("charged");
  });

  test("a real company is never said to have charged anyone", async () => {
    const t = backend();
    const level = await t.mutation(api.levels.fromText, { name: "acme.com", text: "To cancel, call us." });
    const run = await t.mutation(api.runs.start, { quick: true, level });
    await t.mutation(api.bells.hang, { run, ...bell });
    await settle(t);
    expect(JSON.parse(push.mock.calls[0][1]).level).toBe("The acme.com level");
  });

  test.each([
    "http://fcm.googleapis.com/x", "https://evil.com/x", "https://fcm.googleapis.com.evil.com/x", "https://fcm.googleapis.com:444/x",
    "https://a@fcm.googleapis.com/x", "https://notify.windows.com.evil.com", "http://169.254.169.254", "nonsense",
  ])("won't send to %s", (url) => expect(isPushService(url)).toBe(false));
  test("knows the real services", () => {
    for (const url of [bell.endpoint, "https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-by3p.notify.windows.com/w/?token=x"]) {
      expect(isPushService(url)).toBe(true);
    }
  });
});

describe("your account", () => {
  test("remembers what you owe and keeps your name, for run ids you hold", async () => {
    const t = backend();
    const first = await t.mutation(api.runs.start, { quick: true, level: "flexhaus" });
    await settle(t);
    const second = await t.mutation(api.runs.start, { quick: true, level: "noodle-crate", again: first });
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
    const run = await t.mutation(api.runs.start, { level, quick: true });
    expect((await t.query(api.office.ledger, {})).inside).toBe(1);
    while ((await solve(t, run)) !== "escaped");
    const ledger = await t.query(api.office.ledger, {});
    expect(ledger).toMatchObject({ inside: 0, started: 1, charged: 0, gates: [] });
    expect(ledger.recent[0].level).toBe("a homemade level");
    expect(JSON.stringify(ledger)).not.toContain("RUDE");
  });

  test("clearing scores empties it", async () => {
    const t = backend();
    await t.mutation(api.runs.start, { quick: true, level: "flexhaus" });
    await settle(t);
    expect(await t.mutation(internal.office.clearScores, {})).toBe("done");
    expect(await t.query(api.office.ledger, {})).toMatchObject({ inside: 0, started: 0, recent: [] });
  });
});

describe("limits", () => {
  test("one address can't use up everyone's starts", async () => {
    const t = backend();
    const from = (ip: string) => t.withRequestMetadata({ ip });
    for (let i = 0; i < 40; i++) await from("1.1.1.1").mutation(api.runs.start, { quick: true, level: "flexhaus" });
    await expect(from("1.1.1.1").mutation(api.runs.start, { quick: true, level: "flexhaus" })).rejects.toThrow("swamped");
    await from("2.2.2.2").mutation(api.runs.start, { quick: true, level: "flexhaus" });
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

  test("with a key, a busy minute is waited out once", async () => {
    vi.stubEnv("FIRECRAWL_API_KEY", "key");
    let calls = 0;
    vi.stubGlobal("fetch", async () => (++calls === 1 ? new Response("", { status: 429 }) : Response.json({ data: { markdown: "To cancel, call us." } })));
    const read = backend().action(api.levels.fromUrl, { url: "example.com" });
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await read).toMatch(/^[a-z0-9]{8}$/);
    expect(calls).toBe(2);
  });

  test("shows hand-picked pages once they are read, and only those", async () => {
    const t = backend();
    vi.stubGlobal("fetch", async () => Response.json({ data: { markdown: "To cancel, call us on Tuesday." } }));
    await t.action(api.levels.fromUrl, { url: "https://example.com/cancel" });
    expect(await t.query(api.levels.featured, {})).toEqual([]);
    await t.action(api.levels.fromUrl, { url: FEATURED[0].url });
    expect(await t.query(api.levels.featured, {})).toMatchObject([{ hoops: 1, quote: "To cancel, call us on Tuesday." }]);
  });

  test("tells Sentry how the daily reading went", async () => {
    const t = backend();
    const since = Date.now();
    const page = vi.fn(async () => Response.json({ data: { markdown: "To cancel, call us." } }));
    vi.stubGlobal("fetch", page);
    for (const { url } of FEATURED.slice(1)) await t.action(internal.levels.readAgain, { url });
    expect(await t.action(internal.levels.checkIn, { since })).toBe("error, nobody to tell");
    vi.stubEnv("SENTRY_DSN", "https://public@o1.ingest.us.sentry.io/42");
    const told = vi.fn(async (_url: string, _init: RequestInit) => new Response("", { status: 202 }));
    vi.stubGlobal("fetch", told);
    expect(await t.action(internal.levels.checkIn, { since })).toBe("error, told Sentry");
    expect(told.mock.calls[0][0]).toBe("https://o1.ingest.us.sentry.io/api/42/cron/read-the-real-pages/public/");
    vi.stubGlobal("fetch", page);
    await t.action(internal.levels.readAgain, { url: FEATURED[0].url });
    vi.stubGlobal("fetch", told);
    expect(await t.action(internal.levels.checkIn, { since })).toBe("ok, told Sentry");
    expect(JSON.parse(told.mock.calls[1][1].body as string).status).toBe("ok");
  });

  test("leaves out what a person found to be wrong on a featured page", async () => {
    const t = backend();
    const page = FEATURED.find((f) => f.wrong?.includes("login"))!;
    vi.stubGlobal("fetch", async () => Response.json({ data: { markdown: "To cancel, sign in.\nTo cancel, send a signed letter." } }));
    const slug = await t.action(api.levels.fromUrl, { url: page.url });
    expect((await t.query(api.levels.get, { slug }))!.hoops.map((h) => h.kind)).toEqual(["mail"]);
  });

  test("finds a company's own page by name", async () => {
    const t = backend();
    const fetch = vi.fn(async (_url: string, _init: RequestInit) => Response.json({ data: { web: [
      { url: "https://howtocancel.blog/acme", title: "How to cancel Acme" },
      { url: "https://help.acme.com/cancel-your-plan", title: "Cancel your plan" },
    ] } }));
    vi.stubGlobal("fetch", fetch);
    expect(await t.action(api.levels.find, { name: " Acme " })).toEqual([
      { url: "https://help.acme.com/cancel-your-plan", site: "help.acme.com", title: "Cancel your plan" },
    ]);
    expect(fetch.mock.calls[0][0]).toBe("https://api.firecrawl.dev/v2/search");
    // Asked again, it answers from its own notes.
    expect(await t.action(api.levels.find, { name: "ACME" })).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
    await expect(t.action(api.levels.find, { name: "Other" })).rejects.toThrow("Paste");
  });

  test("looks on the company's own site when blogs fill the first search", async () => {
    const asked: string[] = [];
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      asked.push(JSON.parse(init.body as string).query);
      return Response.json({ data: { web: asked.length === 1
        ? [{ url: "https://howtocancel.blog/acme", title: "How to cancel Acme" }]
        : [{ url: "https://faq.acme.com/1", title: "How do I cancel?" }] } });
    });
    expect(await backend().action(api.levels.find, { name: "Acme" })).toMatchObject([{ site: "faq.acme.com" }]);
    expect(asked[1]).toMatch(/^site:acme\.com /);
  });

  test("daily readings: same page counts up, a changed page keeps both, a failed one keeps the last", async () => {
    const t = backend();
    const url = FEATURED[0].url;
    const page = (markdown: string) => vi.stubGlobal("fetch", async () => Response.json({ data: { markdown } }));
    const read = () => t.action(internal.levels.readAgain, { url });
    page("To cancel, call us on Tuesday.");
    expect(await read()).toBe("first reading");
    vi.advanceTimersByTime(86_400_000);
    expect(await read()).toBe("unchanged");
    vi.advanceTimersByTime(86_400_000);
    page("To cancel, send a signed letter.");
    expect(await read()).toBe("changed");
    vi.stubGlobal("fetch", async () => new Response("", { status: 500 }));
    expect(await read()).toBe("failed");
    const history = await t.query(api.levels.history, { url });
    expect(history).toMatchObject({ times: 3, changes: [{ added: [{ kind: "mail" }], dropped: [{ kind: "phone" }] }] });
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
