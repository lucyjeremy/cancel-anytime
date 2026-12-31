import { v, ConvexError } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { code, findLevel } from "./levels";
import { spend } from "./limits";
import { nickname } from "./lib/samples";
import { createRun } from "./runs";

const MAX_RACERS = 8;
const COUNTDOWN_MS = 4_000;
const key = v.string();

function checkKey(playerKey: string) {
  if (playerKey.length > 64) throw new ConvexError("Reload the page and try again.");
}

const add = (ctx: MutationCtx, race: Id<"races">, playerKey: string, host: boolean) =>
  ctx.db.insert("racers", { race, key: playerKey, host, player: nickname(Math.floor(Math.random() * 90_000)) });

const find = (ctx: { db: MutationCtx["db"] }, raceCode: string) =>
  ctx.db.query("races").withIndex("by_code", (q) => q.eq("code", raceCode)).unique();

export const open = mutation({
  args: { level: v.string(), key },
  handler: async (ctx, args) => {
    checkKey(args.key);
    await spend(ctx, "start");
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
    checkKey(args.key);
    const race = await find(ctx, args.code);
    if (!race || race.startAt) return;
    const racers = await ctx.db.query("racers").withIndex("by_race_and_key", (q) => q.eq("race", race._id)).collect();
    if (racers.some((r) => r.key === args.key)) return;
    if (racers.length >= MAX_RACERS) throw new ConvexError("This race is full.");
    await add(ctx, race._id, args.key, false);
  },
});

/** Everyone gets the same seed, so the same gates with the same traps. Also starts a rematch. */
export const go = mutation({
  args: { code: v.string(), key },
  handler: async (ctx, args) => {
    const race = await find(ctx, args.code);
    if (!race) return;
    const racers = await ctx.db.query("racers").withIndex("by_race_and_key", (q) => q.eq("race", race._id)).collect();
    if (!racers.some((r) => r.key === args.key && r.host)) throw new ConvexError("Only the host can start.");
    for (const racer of racers) {
      if (racer.run && (await ctx.db.get(racer.run))?.status === "running") return;
    }
    // Opening the race already paid for the first run.
    await spend(ctx, "start", race.startAt ? racers.length : racers.length - 1);
    const startAt = Date.now() + COUNTDOWN_MS;
    const seed = race.startAt ? Math.floor(Math.random() * 2 ** 31) : race.seed;
    await ctx.db.patch(race._id, { startAt, seed });
    for (const racer of racers) {
      const run = await createRun(ctx, {
        level: race.level, seed, startAt, player: racer.player, race: race._id,
      });
      await ctx.db.patch(racer._id, { run });
    }
  },
});

/** What everyone sees. Takes no key, so all racers share one cached result. */
export const board = query({
  args: { code: v.string() },
  handler: async (ctx, args) => {
    const race = await ctx.db.query("races").withIndex("by_code", (q) => q.eq("code", args.code)).unique();
    if (!race) return null;
    const racers = await ctx.db.query("racers").withIndex("by_race_and_key", (q) => q.eq("race", race._id)).collect();
    return {
      level: race.level,
      levelName: (await findLevel(ctx, race.level))?.name ?? "",
      startAt: race.startAt ?? null,
      racers: await Promise.all(
        racers.map(async (racer) => {
          const run = racer.run ? await ctx.db.get(racer.run) : null;
          return {
            id: racer._id,
            player: racer.player,
            step: run?.step ?? 0,
            total: run?.gates.length ?? 0,
            status: run?.status ?? null,
            ms: run?.ms ?? null,
          };
        }),
      ),
    };
  },
});

/** Run ids are the only key to a run, so you are only ever told your own. */
export const mine = query({
  args: { code: v.string(), key },
  handler: async (ctx, args) => {
    const race = await ctx.db.query("races").withIndex("by_code", (q) => q.eq("code", args.code)).unique();
    const racer = race && (await ctx.db
      .query("racers")
      .withIndex("by_race_and_key", (q) => q.eq("race", race._id).eq("key", args.key))
      .unique());
    return racer ? { id: racer._id, host: racer.host, run: racer.run ?? null } : null;
  },
});
