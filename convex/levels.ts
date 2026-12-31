import { v, ConvexError } from "convex/values";
import { action, internalMutation, mutation, query, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { limits } from "./limits";
import { readPolicy, type Hoop } from "./lib/policy";
import { samples, type Level } from "./lib/samples";
import { hoop } from "./schema";

const CACHE_MS = 7 * 24 * 60 * 60 * 1000;

export async function findLevel(ctx: QueryCtx, slug: string): Promise<Level | null> {
  const sample = samples.find((s) => s.slug === slug);
  if (sample) return sample;
  const row = await ctx.db.query("levels").withIndex("by_slug", (q) => q.eq("slug", slug)).unique();
  if (!row) return null;
  return {
    slug: row.slug,
    name: row.name,
    tagline: row.source === "url" ? "Built from a real page." : "Built from pasted text.",
    source: row.source,
    url: row.url,
    hoops: row.hoops as Hoop[],
  };
}

export const list = query({ args: {}, handler: async () => samples });

export const get = query({
  args: { slug: v.string() },
  handler: (ctx, { slug }) => findLevel(ctx, slug),
});

/** Accepts public https pages only. Firecrawl does the fetching, not this server. */
export function cleanUrl(input: string): URL {
  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(input.trim()) ? input.trim() : `https://${input.trim()}`);
  } catch {
    throw new ConvexError("That doesn't look like a web address.");
  }
  const host = url.hostname;
  if (
    !/^https?:$/.test(url.protocol) || url.username || url.password || url.port ||
    !/\.[a-z][a-z0-9-]+$/i.test(host) || /\.(local|internal|localhost|test)$/i.test(host)
  ) {
    throw new ConvexError("Use the address of a public web page.");
  }
  url.protocol = "https:";
  url.hash = "";
  return url;
}

function check(text: string): Hoop[] {
  const reading = readPolicy(text);
  if (!reading.mentionsCancel) {
    throw new ConvexError("Nothing here mentions cancelling. Try the page that explains how to cancel.");
  }
  return reading.hoops;
}

export const fromText = mutation({
  args: { name: v.string(), text: v.string() },
  handler: async (ctx, args): Promise<string> => {
    const name = args.name.trim().slice(0, 40) || "Mystery Subscription";
    if (args.text.length > 60_000) throw new ConvexError("That's too long. Paste only the cancellation section.");
    const hoops = check(args.text);
    await limits.limit(ctx, "readText", { throws: true });
    return save(ctx, { name, source: "text", hoops });
  },
});

export const begin = internalMutation({
  args: { url: v.string() },
  handler: async (ctx, { url }): Promise<string | null> => {
    const known = await ctx.db.query("levels").withIndex("by_url", (q) => q.eq("url", url)).order("desc").first();
    if (known && known.readAt > Date.now() - CACHE_MS) return known.slug;
    const { ok } = await limits.limit(ctx, "readUrl");
    if (!ok) throw new ConvexError("Lots of pages are being read right now. Paste the text instead, or try later.");
    return null;
  },
});

type LevelInput = { name: string; source: "url" | "text"; url?: string; hoops: Hoop[] };
async function save(ctx: { db: import("./_generated/server").MutationCtx["db"] }, level: LevelInput) {
  const slug = code(8);
  await ctx.db.insert("levels", { ...level, slug, readAt: Date.now() });
  return slug;
}

export const store = internalMutation({
  args: { name: v.string(), url: v.string(), hoops: v.array(hoop) },
  handler: (ctx, { name, url, hoops }) => save(ctx, { name, url, hoops: hoops as Hoop[], source: "url" }),
});

export const fromUrl = action({
  args: { url: v.string() },
  handler: async (ctx, args): Promise<string> => {
    const url = cleanUrl(args.url);
    const known = await ctx.runMutation(internal.levels.begin, { url: url.href });
    if (known) return known;

    // Firecrawl reads pages without a key up to a small daily cap. A key lifts it.
    const key = process.env.FIRECRAWL_API_KEY;
    const response = await fetch("https://api.firecrawl.dev/v2/scrape", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key && { Authorization: `Bearer ${key}` }) },
      body: JSON.stringify({ url: url.href, formats: ["markdown"], onlyMainContent: true, timeout: 30_000 }),
    }).catch(() => null);
    if (response?.status === 429) {
      console.error("firecrawl limit reached", { keyed: !!key });
      throw new ConvexError("We've read all the pages we can for now. Paste the text instead.");
    }
    const body = response?.ok ? await response.json().catch(() => null) : null;
    const text = body?.data?.markdown;
    const status = body?.data?.metadata?.statusCode ?? 200;
    if (typeof text !== "string" || !text.trim() || status >= 400) {
      console.error("firecrawl scrape failed", { http: response?.status, page: status });
      throw new ConvexError("We couldn't read that page. Paste its text instead.");
    }
    return ctx.runMutation(internal.levels.store, {
      name: url.hostname.replace(/^(www|help|support)\./, ""),
      url: url.href,
      hoops: check(text),
    });
  },
});

export function code(length: number) {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
}
