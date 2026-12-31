"use node";
import { v } from "convex/values";
import { sendNotification } from "web-push";
import { internalAction } from "./_generated/server";

/**
 * Sends the bill to a player who asked us to prove it. Standard Web Push, so
 * it reaches a browser whose tab is long gone. One bell, one run, one message.
 */
export const send = internalAction({
  args: { endpoint: v.string(), p256dh: v.string(), auth: v.string(), run: v.id("runs"), level: v.string() },
  handler: async (_ctx, { endpoint, p256dh, auth, run, level }) => {
    const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, CONVEX_SITE_URL, CONVEX_CLOUD_URL } = process.env;
    if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) return;
    try {
      await sendNotification({ endpoint, keys: { p256dh, auth } }, JSON.stringify({ run, level, server: CONVEX_CLOUD_URL }), {
        // Someone who quit the browser too still gets it when they open it again.
        TTL: 86_400,
        urgency: "high",
        timeout: 10_000,
        vapidDetails: { subject: CONVEX_SITE_URL!, publicKey: VAPID_PUBLIC_KEY, privateKey: VAPID_PRIVATE_KEY },
      });
    } catch (error) {
      // The run is already settled. A bill that can't be delivered changes nothing.
      console.error("web push failed", { status: (error as { statusCode?: number }).statusCode ?? "no reply" });
    }
  },
});
