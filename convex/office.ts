import { v } from "convex/values";
import { internalMutation, query } from "./_generated/server";
import { samples } from "./lib/samples";
import { PRICE_CENTS } from "./runs";

const KINDS = ["maze", "hold", "call", "letter", "window", "reason", "offer", "negative", "shame", "confirm"];

/** The public ledger: who is inside, who got out, and where people get stuck. */
export const ledger = query({
  args: {},
  handler: async (ctx) => {
    const recent = await ctx.db.query("runs").withIndex("by_endedAt", (q) => q.gt("endedAt", 0)).order("desc").take(8);
    const sum = async (key: string) => {
      const rows = await ctx.db.query("tallies").withIndex("by_key_and_shard", (q) => q.eq("key", key)).collect();
      const total = (field: "seen" | "wrong" | "trapped") => rows.reduce((n, row) => n + row[field], 0);
      return { seen: total("seen"), stuck: total("wrong") + total("trapped"), trapped: total("trapped") };
    };
    const [came, left] = await Promise.all([sum("in"), sum("out")]);
    const gates = await Promise.all(KINDS.map(async (kind) => ({ kind, stuck: (await sum(kind)).stuck })));
    return {
      inside: Math.max(0, came.seen - left.seen),
      started: came.seen,
      charged: left.trapped,
      chargedCents: left.trapped * PRICE_CENTS,
      gates: gates.filter((g) => g.stuck > 0).sort((a, b) => b.stuck - a.stuck),
      recent: recent.map((r) => ({
        id: r._creationTime,
        player: r.player,
        // Visitors name their own levels, so those names stay off the home page.
        level: samples.some((s) => s.slug === r.level) ? r.levelName : "a homemade level",
        status: r.status,
        ms: r.ms ?? 0,
        stuckOn: r.gates[Math.min(r.step, r.gates.length - 1)].kind,
      })),
    };
  },
});

export const fastest = query({
  args: { level: v.string() },
  handler: async (ctx, { level }) => {
    const rows = await ctx.db
      .query("runs")
      .withIndex("by_level_status_ms", (q) => q.eq("level", level).eq("status", "escaped"))
      .take(5);
    return rows.map((r) => ({ player: r.player, ms: r.ms ?? 0, wrong: r.wrong }));
  },
});

/** Wipes scores and races, a batch at a time. Run by hand to clear test runs. */
export const clearScores = internalMutation({
  args: {},
  handler: async (ctx) => {
    let left = false;
    for (const table of ["runs", "tallies", "races", "racers"] as const) {
      const rows = await ctx.db.query(table).take(200);
      for (const row of rows) await ctx.db.delete(row._id);
      left ||= rows.length === 200;
    }
    return left ? "run again" : "done";
  },
});
