import { v, ConvexError } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { code, findLevel } from "./levels";
import { limits } from "./limits";
import { nickname } from "./lib/samples";
import { createRun } from "./runs";

const MAX_RACERS = 8;
const COUNTDOWN_MS = 4_000;
const key = v.string();

const add = (ctx: MutationCtx, race: Id<"races">, playerKey: string, host: boolean) =>
  ctx.db.insert("racers", { race, key: playerKey, host, player: nickname(Math.floor(Math.random() * 90_000)) });

const find = (ctx: { db: MutationCtx["db"] }, raceCode: string) =>
  ctx.db.query("races").withIndex("by_code", (q) => q.eq("code", raceCode)).unique();

export const open = mutation({
  args: { level: v.string(), key },
  handler: async (ctx, args) => {
    await limits.limit(ctx, "start", { throws: true });
    if (!(await findLevel(ctx, args.level))) throw new ConvexError("We can't find that subscription.");
    const raceCode = code(5);
    const race = await ctx.db.insert("races", {
      code: raceCode,
      level: args.level,
      seed: Math.floor(Math.random() * 2 ** 31),
    });
    await add(ctx, race, args.key, true);
    return raceCode;
  },
});

export const join = mutation({
  args: { code: v.string(), key },
  handler: async (ctx, args) => {
    const race = await find(ctx, args.code);
    if (!race || race.startAt) return;
    const racers = await ctx.db.query("racers").withIndex("by_race_and_key", (q) => q.eq("race", race._id)).collect();
    if (racers.some((r) => r.key === args.key)) return;
    if (racers.length >= MAX_RACERS) throw new ConvexError("This race is full.");
    await add(ctx, race._id, args.key, false);
  },
});

/** Everyone gets the same seed, so the same gates with the same traps. */
export const go = mutation({
  args: { code: v.string(), key },
  handler: async (ctx, args) => {
    const race = await find(ctx, args.code);
    if (!race || race.startAt) return;
    const racers = await ctx.db.query("racers").withIndex("by_race_and_key", (q) => q.eq("race", race._id)).collect();
    if (!racers.some((r) => r.key === args.key && r.host)) throw new ConvexError("Only the host can start.");
    const startAt = Date.now() + COUNTDOWN_MS;
    await ctx.db.patch(race._id, { startAt });
    for (const racer of racers) {
      const run = await createRun(ctx, {
        level: race.level, seed: race.seed, startAt, player: racer.player, race: race._id,
      });
      await ctx.db.patch(racer._id, { run });
    }
  },
});

/** Run ids are the only key to a run, so you are only ever told your own. */
export const get = query({
  args: { code: v.string(), key },
  handler: async (ctx, args) => {
    const race = await ctx.db.query("races").withIndex("by_code", (q) => q.eq("code", args.code)).unique();
    if (!race) return null;
    const level = await findLevel(ctx, race.level);
    const racers = await ctx.db.query("racers").withIndex("by_race_and_key", (q) => q.eq("race", race._id)).collect();
    const rows = await Promise.all(
      racers.map(async (r) => {
        const run = r.run ? await ctx.db.get(r.run) : null;
        return {
          player: r.player,
          host: r.host,
          you: r.key === args.key,
          step: run?.step ?? 0,
          total: run?.gates.length ?? 0,
          status: run?.status ?? null,
          ms: run?.ms ?? null,
        };
      }),
    );
    const mine = racers.find((r) => r.key === args.key);
    return {
      level: race.level,
      levelName: level?.name ?? "",
      startAt: race.startAt ?? null,
      racers: rows,
      isHost: !!mine?.host,
      run: mine?.run ?? null,
    };
  },
});
