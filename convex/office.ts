import { v } from "convex/values";
import { query } from "./_generated/server";
import { PRICE_CENTS } from "./runs";

const KINDS = ["maze", "hold", "letter", "window", "reason", "offer", "negative", "shame"];

/** The public ledger: who is inside, who got out, and where people get stuck. */
export const ledger = query({
  args: {},
  handler: async (ctx) => {
    const inside = await ctx.db.query("runs").withIndex("by_status_and_startAt", (q) => q.eq("status", "running")).take(200);
    const recent = await ctx.db.query("runs").withIndex("by_endedAt", (q) => q.gt("endedAt", 0)).order("desc").take(8);
    const sum = async (key: string) => {
      const rows = await ctx.db.query("tallies").withIndex("by_key_and_shard", (q) => q.eq("key", key)).collect();
      return rows.reduce(
        (a, r) => ({ seen: a.seen + r.seen, wrong: a.wrong + r.wrong, trapped: a.trapped + r.trapped }),
        { seen: 0, wrong: 0, trapped: 0 },
      );
    };
    const all = await sum("all");
    const gates = await Promise.all(KINDS.map(async (kind) => ({ kind, ...(await sum(kind)) })));
    return {
      inside: inside.length,
      started: all.seen,
      charged: all.trapped,
      chargedCents: all.trapped * PRICE_CENTS,
      gates: gates.filter((g) => g.wrong + g.trapped > 0).sort((a, b) => b.wrong + b.trapped - (a.wrong + a.trapped)),
      recent: recent.map((r) => ({
        id: r._creationTime,
        player: r.player,
        level: r.levelName,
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
