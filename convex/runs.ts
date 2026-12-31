import { v, ConvexError } from "convex/values";
import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { spend } from "./limits";
import { findLevel } from "./levels";
import { accepts, buildGate, buildGates, planGates, RUN_MS, toPublic, type Gate, type GateKind } from "./lib/gates";
import { nickname } from "./lib/samples";

const SHARDS = 16;
export const PRICE_CENTS = 4999;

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
  const gates = buildGates(planGates(level.hoops), level.name, args.seed);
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
  args: { level: v.string(), again: v.optional(v.string()) },
  handler: async (ctx, { level, again }) => {
    await spend(ctx, "start");
    // A returning customer keeps the name on their earlier bill. Nobody types one.
    const id = again === undefined ? null : ctx.db.normalizeId("runs", again);
    const player = id ? (await ctx.db.get(id))?.player : undefined;
    return createRun(ctx, { level, seed: Math.floor(Math.random() * 2 ** 31), startAt: Date.now(), player });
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
      holdAt: run.holdAt ?? null,
      ms: run.ms ?? null,
      stuckOn: last.kind,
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

/**
 * The only way through a gate. `step` makes a double click harmless: an answer
 * meant for a gate you already left is ignored.
 */
export const answer = mutation({
  args: { run: v.id("runs"), step: v.number(), answer: v.string() },
  handler: async (ctx, args): Promise<"through" | "back" | "ignored" | "escaped"> => {
    const state = await live(ctx, args.run);
    if (!state || state.run.step !== args.step) return "ignored";
    const { run, now } = state;
    const gate = run.gates[run.step] as Gate;

    if (gate.kind === "hold") {
      // The server timed the hold itself. The client's word is not enough.
      if (run.holdAt === undefined || now - run.holdAt < gate.holdMs!) return "ignored";
    }

    if (!accepts(gate, args.answer)) {
      await tally(ctx, gate.kind, { wrong: 1 });
      const step = Math.max(0, run.step - 1);
      const wrong = run.wrong + 1;
      // Fresh paperwork for both gates, so the answers move.
      const gates = run.gates.map((g, i) =>
        i === step || i === run.step
          ? buildGate(
              { kind: g.kind as GateKind, quote: g.quote, hoop: g.hoop },
              run.levelName,
              run.seed + i * 7919 + wrong * 104_729,
            )
          : g,
      );
      await ctx.db.patch(run._id, { step, wrong, gates, holdAt: undefined });
      return "back";
    }

    const step = run.step + 1;
    if (step < run.gates.length) {
      await ctx.db.patch(run._id, { step, holdAt: undefined });
      return "through";
    }
    if (run.chargeId) await ctx.scheduler.cancel(run.chargeId);
    await finish(ctx, run, "escaped", now);
    return "escaped";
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
