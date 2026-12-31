import { v, ConvexError } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";
import { spend } from "./limits";
import { samples } from "./lib/samples";

/**
 * The browser tells us where to send its notification, so a stranger could
 * name any address. Only the browser makers' own push services are allowed.
 */
export function isPushService(endpoint: string): boolean {
  if (endpoint.length > 1000) return false;
  try {
    const url = new URL(endpoint);
    return (
      url.protocol === "https:" && !url.port && !url.username && !url.password &&
      (["fcm.googleapis.com", "updates.push.services.mozilla.com", "web.push.apple.com"].includes(url.hostname) ||
        url.hostname.endsWith(".notify.windows.com"))
    );
  } catch {
    return false;
  }
}

/** The public half of the key pair browsers check our notifications against. */
export const key = query({ args: {}, handler: async () => process.env.VAPID_PUBLIC_KEY ?? null });

export const hang = mutation({
  args: { run: v.id("runs"), endpoint: v.string(), p256dh: v.string(), auth: v.string() },
  handler: async (ctx, { run, endpoint, p256dh, auth }) => {
    if (!isPushService(endpoint) || !/^[\w-]{80,100}=*$/.test(p256dh) || !/^[\w-]{16,40}=*$/.test(auth)) {
      throw new ConvexError("This browser's notifications aren't supported.");
    }
    if ((await ctx.db.get(run))?.status !== "running") return false;
    await spend(ctx, "bell");
    await take(ctx, run);
    await ctx.db.insert("bells", { run, endpoint, p256dh, auth });
    return true;
  },
});

async function take(ctx: MutationCtx, run: Doc<"runs">["_id"]) {
  const bell = await ctx.db.query("bells").withIndex("by_run", (q) => q.eq("run", run)).unique();
  if (bell) await ctx.db.delete(bell._id);
  return bell;
}

/** The browser reports back once, after showing the notification. */
export const shown = mutation({
  args: { run: v.id("runs") },
  handler: async (ctx, { run }) => {
    const row = await ctx.db.get(run);
    if (row?.billSentAt && !row.billShownAt) await ctx.db.patch(run, { billShownAt: Date.now() });
  },
});

/** Takes the bell down when a run ends, and rings it only if the run was charged. */
export async function settleBell(ctx: MutationCtx, run: Doc<"runs">, charged: boolean) {
  const bell = await take(ctx, run._id);
  if (!bell || !charged) return;
  const { endpoint, p256dh, auth } = bell;
  await ctx.db.patch(run._id, { billSentAt: Date.now() });
  const made = samples.some((s) => s.slug === run.level);
  await ctx.scheduler.runAfter(0, internal.bill.send, {
    endpoint, p256dh, auth, run: run._id, level: made ? run.levelName : `The ${run.levelName} level`,
  });
}
