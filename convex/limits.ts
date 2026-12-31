import { ConvexError } from "convex/values";
import { DAY, HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";
import type { MutationCtx } from "./_generated/server";

/**
 * There are no accounts, so each address gets its own allowance and everyone
 * shares a larger one. The per-address start limit leaves room for a classroom
 * racing over one connection. The shared start limit is sharded: on a single row,
 * people starting at the same moment would block each other.
 */
const limits = new RateLimiter(components.rateLimiter, {
  start: { kind: "token bucket", rate: 600, period: MINUTE, capacity: 600, shards: 12 },
  startEach: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 40 },
  readText: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 60 },
  readTextEach: { kind: "token bucket", rate: 6, period: MINUTE, capacity: 10 },
  readUrl: { kind: "token bucket", rate: 40, period: HOUR, capacity: 20 },
  listen: { kind: "token bucket", rate: 600, period: HOUR, capacity: 120, shards: 6 },
  listenEach: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 20 },
  bell: { kind: "token bucket", rate: 300, period: MINUTE, capacity: 300, shards: 6 },
  bellEach: { kind: "token bucket", rate: 20, period: MINUTE, capacity: 20 },
  // Searches cost Firecrawl credits, and those are counted by the month.
  search: { kind: "token bucket", rate: 480, period: DAY, capacity: 150 },
  searchEach: { kind: "token bucket", rate: 40, period: DAY, capacity: 15 },
  readUrlEach: { kind: "token bucket", rate: 10, period: HOUR, capacity: 6 },
});

const BUSY = {
  start: "The office is swamped. Try again in a minute.",
  readText: "That's a lot of paperwork. Try again in a minute.",
  listen: "Greg's line is jammed. Type it instead.",
  bell: "Too many bells ringing. Try again in a minute.",
  search: "Too many searches at once. Paste a link instead, or try later.",
  readUrl: "Too many pages at once. Paste the text instead, or try later.",
};

export async function spend(ctx: MutationCtx, name: keyof typeof BUSY, count = 1) {
  if (count < 1) return;
  const { ip } = await ctx.meta.getRequestMetadata();
  const each = !ip || (await limits.limit(ctx, `${name}Each`, { key: ip, count })).ok;
  if (!each || !(await limits.limit(ctx, name, { count })).ok) throw new ConvexError(BUSY[name]);
}
