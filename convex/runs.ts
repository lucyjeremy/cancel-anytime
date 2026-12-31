import { v, ConvexError } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { settleBell } from "./bells";
import { spend } from "./limits";
import { findLevel } from "./levels";
import { accepts, buildGate, buildGates, planGates, RUN_MS, toPublic, type Gate, type GateKind } from "./lib/gates";
import { judge, loses, REPLIES } from "./lib/greg";
import { nickname, samples } from "./lib/samples";

const SHARDS = 16;
const isReal = (level: string) => !samples.some((sample) => sample.slug === level);
export const PRICE_CENTS = 4999;
/** Time to enjoy being a member before the clock starts. */
const WELCOME_MS = 2_200;

type Counts = { seen?: number; wrong?: number; trapped?: number };

async function tally(ctx: MutationCtx, key: string, { seen = 0, wrong = 0, trapped = 0 }: Counts) {
  const shard = Math.floor(Math.random() * SHARDS);
  const row = await ctx.db
    .query("tallies")
    .withIndex("by_key_and_shard", (q) => q.eq("key", key).eq("shard", shard))
    .unique();
  if (row) await ctx.db.patch(row._id, { seen: row.seen + seen, wrong: row.wrong + wrong, trapped: row.trapped + trapped });
  else await ctx.db.insert("tallies", { key, shard, seen, wrong, trapped });
}

/** Creates a run and books its charge. Closing the tab does not unbook it. */
export async function createRun(
  ctx: MutationCtx,
  args: { level: string; seed: number; startAt: number; player?: string; race?: Id<"races"> },
) {
  const level = await findLevel(ctx, args.level);
  if (!level) throw new ConvexError("We can't find that subscription.");
  const real = level.source !== "sample";
  const gates = buildGates(planGates(level.hoops, real), level.name, args.seed, real);
  const deadline = args.startAt + RUN_MS;
  const id = await ctx.db.insert("runs", {
    level: level.slug,
    levelName: level.name,
    player: args.player ?? nickname(Math.floor(Math.random() * 90_000)),
    seed: args.seed,
    status: "running",
    gates,
    step: 0,
    wrong: 0,
    startAt: args.startAt,
    deadline,
    race: args.race,
  });
  const chargeId = await ctx.scheduler.runAt(deadline, internal.runs.charge, { run: id });
  await ctx.db.patch(id, { chargeId });
  await tally(ctx, "in", { seen: 1 });
  return id;
}

export const start = mutation({
  args: { level: v.string(), again: v.optional(v.string()), quick: v.optional(v.boolean()) },
  handler: async (ctx, { level, again, quick }) => {
    await spend(ctx, "start");
    // A returning customer keeps the name on their earlier bill. Nobody types one.
    const id = again === undefined ? null : ctx.db.normalizeId("runs", again);
    const player = id ? (await ctx.db.get(id))?.player : undefined;
    return createRun(ctx, { level, seed: Math.floor(Math.random() * 2 ** 31), startAt: Date.now() + (quick ? 0 : WELCOME_MS), player });
  },
});

/** The bill for the runs this browser remembers. Knowing a run's id is what makes it yours. */
export const account = query({
  args: { runs: v.array(v.string()) },
  handler: async (ctx, args) => {
    const found = await Promise.all(
      args.runs.slice(0, 20).map(async (text) => {
        const id = ctx.db.normalizeId("runs", text);
        const run = id && (await ctx.db.get(id));
        return run && {
          run: text,
          level: run.level,
          levelName: run.levelName,
          player: run.player,
          status: run.status,
          deadline: run.deadline,
          endedAt: run.endedAt ?? null,
        };
      }),
    );
    const runs = found.filter((run) => run !== null);
    const charges = runs.filter((run) => run.status === "charged").length;
    return { runs, charges, owedCents: charges * PRICE_CENTS };
  },
});

/** Queries are cached, so the client asks a mutation for the server's clock. */
export const clock = mutation({ args: {}, handler: async () => Date.now() });

export const get = query({
  args: { run: v.string() },
  handler: async (ctx, args) => {
    const id = ctx.db.normalizeId("runs", args.run);
    const run = id && (await ctx.db.get(id));
    if (!run) return null;
    const current = run.status === "running" ? run.gates[run.step] : null;
    const last = run.gates[Math.min(run.step, run.gates.length - 1)];
    return {
      level: run.level,
      levelName: run.levelName,
      player: run.player,
      status: run.status,
      step: run.step,
      total: run.gates.length,
      wrong: run.wrong,
      startAt: run.startAt,
      deadline: run.deadline,
      bookedAt: run._creationTime,
      endedAt: run.endedAt ?? null,
      holdAt: run.holdAt ?? null,
      ms: run.ms ?? null,
      stuckOn: last.kind,
      race: run.race !== undefined,
      heard: run.heard ?? null,
      real: isReal(run.level),
      gate: current ? toPublic(current as Gate) : null,
    };
  },
});

async function finish(ctx: MutationCtx, run: Doc<"runs">, status: "escaped" | "charged", now: number) {
  await ctx.db.patch(run._id, {
    status,
    step: status === "escaped" ? run.gates.length : run.step,
    endedAt: now,
    ms: Math.min(now, run.deadline) - run.startAt,
    holdAt: undefined,
    chargeId: undefined,
  });
  await settleBell(ctx, run, status === "charged");
  await tally(ctx, "out", { seen: 1, trapped: status === "charged" ? 1 : 0 });
  if (status === "charged") {
    await tally(ctx, run.gates[Math.min(run.step, run.gates.length - 1)].kind, { trapped: 1 });
  }
}

async function live(ctx: MutationCtx, id: Id<"runs">) {
  const run = await ctx.db.get(id);
  if (!run || run.status !== "running") return null;
  const now = Date.now();
  if (now < run.startAt) return null;
  if (now >= run.deadline) {
    if (run.chargeId) await ctx.scheduler.cancel(run.chargeId);
    await finish(ctx, run, "charged", now);
    return null;
  }
  return { run, now };
}

export const hold = mutation({
  args: { run: v.id("runs"), down: v.boolean() },
  handler: async (ctx, args) => {
    const state = await live(ctx, args.run);
    if (!state || state.run.gates[state.run.step].kind !== "hold") return;
    await ctx.db.patch(args.run, { holdAt: args.down ? state.now : undefined });
  },
});

type Outcome = "through" | "back" | "ignored" | "escaped";

async function advance(ctx: MutationCtx, run: Doc<"runs">, now: number, extra: Partial<Doc<"runs">> = {}): Promise<Outcome> {
  const step = run.step + 1;
  if (step < run.gates.length) {
    await ctx.db.patch(run._id, { ...extra, step, holdAt: undefined });
    return "through";
  }
  if (run.chargeId) await ctx.scheduler.cancel(run.chargeId);
  await finish(ctx, run, "escaped", now);
  return "escaped";
}

/** Back one step, with fresh paperwork for both, so the answers move. */
async function sendBack(ctx: MutationCtx, run: Doc<"runs">, extra: Partial<Doc<"runs">> = {}): Promise<Outcome> {
  await tally(ctx, run.gates[run.step].kind, { wrong: 1 });
  const step = Math.max(0, run.step - 1);
  const wrong = run.wrong + 1;
  const gates = run.gates.map((g, i) =>
    i === step || i === run.step
      ? buildGate(
          { kind: g.kind as GateKind, quote: g.quote, hoop: g.hoop },
          run.levelName,
          run.seed + i * 7919 + wrong * 104_729,
          isReal(run.level),
        )
      : g,
  );
  await ctx.db.patch(run._id, { ...extra, step, wrong, gates, holdAt: undefined });
  return "back";
}

/**
 * The way through every gate but Greg. `step` makes a double click harmless: an
 * answer meant for a gate you already left is ignored.
 */
export const answer = mutation({
  args: { run: v.id("runs"), step: v.number(), answer: v.string() },
  handler: async (ctx, args): Promise<Outcome> => {
    const state = await live(ctx, args.run);
    if (!state || state.run.step !== args.step) return "ignored";
    const { run, now } = state;
    const gate = run.gates[run.step] as Gate;
    if (gate.kind === "call") return "ignored";
    if (gate.kind === "hold") {
      // The server timed the hold itself. The client's word is not enough.
      if (run.holdAt === undefined || now - run.holdAt < gate.holdMs!) return "ignored";
    }
    return accepts(gate, args.answer) ? advance(ctx, run, now) : sendBack(ctx, run);
  },
});

/** One thing said to Greg, typed or transcribed. `judge` decides, by the words. */
async function reply(ctx: MutationCtx, args: { run: Id<"runs">; step: number; text: string }) {
  const state = await live(ctx, args.run);
  if (!state || state.run.step !== args.step || state.run.gates[args.step].kind !== "call") {
    return { outcome: "ignored" as Outcome, verdict: "unclear", word: "", reply: "" };
  }
  const { run, now } = state;
  const { verdict, word } = judge(args.text.slice(0, 300));
  const times = (run.heard?.times ?? 0) + 1;
  const lines = REPLIES[verdict];
  const yeses = (run.heard?.yeses ?? 0) + (verdict === "yes" ? 1 : 0);
  const heard = { verdict, word, reply: lines[(times - 1) % lines.length], times, yeses };
  let outcome: Outcome = "ignored";
  if (verdict === "out") outcome = await advance(ctx, run, now, { heard });
  else if (loses(verdict)) outcome = await sendBack(ctx, run, { heard });
  else await ctx.db.patch(run._id, { heard });
  return { outcome, verdict, word, reply: heard.reply };
}

export const say = mutation({
  args: { run: v.id("runs"), step: v.number(), text: v.string() },
  handler: reply,
});

export const hear = internalMutation({
  args: { run: v.id("runs"), step: v.number(), text: v.string() },
  handler: reply,
});

/** Checked before a recording is sent anywhere, so only a live call costs anything. */
export const pickUp = internalMutation({
  args: { run: v.id("runs"), step: v.number() },
  handler: async (ctx, args) => {
    const state = await live(ctx, args.run);
    if (!state || state.run.step !== args.step || state.run.gates[args.step].kind !== "call") return false;
    await spend(ctx, "listen");
    return true;
  },
});

/** Booked at the start of every run. Fires unless the player got out. */
export const charge = internalMutation({
  args: { run: v.id("runs") },
  handler: async (ctx, args) => {
    const run = await ctx.db.get(args.run);
    if (run?.status === "running") await finish(ctx, run, "charged", Date.now());
  },
});
