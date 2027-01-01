import { v, ConvexError } from "convex/values";
import { action, internalAction, internalMutation, internalQuery, mutation, query, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { spend } from "./limits";
import { FEATURED } from "./lib/featured";
import { checkInUrl } from "./lib/monitor";
import { ownSite, pick, plain, saysCancel, type Found, type Result } from "./lib/pick";
import { counted, readPolicy, RULES_VERSION, type Hoop } from "./lib/policy";
import { samples, type Level } from "./lib/samples";
import { hoop } from "./schema";

const RETRY_MS = 9_000;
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

/** Real pages on the home page: which site, how many hoops, and one of its own sentences. */
export const featured = query({
  args: {},
  handler: async (ctx) => {
    const rows = await Promise.all(
      FEATURED.map(async ({ url, show }) => {
        const row = await ctx.db.query("levels").withIndex("by_url", (q) => q.eq("url", url)).order("desc").first();
        const shown = row && (row.hoops.find((h) => h.kind === show) ?? row.hoops[0]);
        return shown ? { slug: row.slug, name: row.name, hoops: counted(row.hoops), quote: shown.quote } : null;
      }),
    );
    return rows.filter((row) => row !== null).sort((a, b) => b.hoops - a.hoops);
  },
});

export const get = query({
  args: { slug: v.string() },
  handler: (ctx, { slug }) => findLevel(ctx, slug),
});

/** Accepts public https pages only. Firecrawl does the fetching, not this server. */
export function cleanUrl(input: string): URL {
  let url: URL;
  if (input.length > 2000) throw new ConvexError("That doesn't look like a web address.");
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
    await spend(ctx, "readText");
    return save(ctx, { name, source: "text", hoops });
  },
});

export const begin = internalMutation({
  args: { url: v.string() },
  handler: async (ctx, { url }): Promise<string | null> => {
    const known = await ctx.db.query("levels").withIndex("by_url", (q) => q.eq("url", url)).order("desc").first();
    if (known && known.rules === RULES_VERSION && known.readAt > Date.now() - CACHE_MS) return known.slug;
    await spend(ctx, "readUrl");
    return null;
  },
});

type LevelInput = { name: string; source: "url" | "text"; url?: string; hoops: Hoop[] };
async function save(ctx: { db: import("./_generated/server").MutationCtx["db"] }, level: LevelInput) {
  const slug = code(8);
  await ctx.db.insert("levels", { ...level, slug, readAt: Date.now(), rules: RULES_VERSION });
  return slug;
}

export const store = internalMutation({
  args: { name: v.string(), url: v.string(), hoops: v.array(hoop) },
  handler: (ctx, { name, url, hoops }) => save(ctx, { name, url, hoops: hoops as Hoop[], source: "url" }),
});

/** Firecrawl works without a key up to a small daily cap. A key lifts it. */
async function firecrawl(path: "scrape" | "search", body: object): Promise<Response | null> {
  const key = process.env.FIRECRAWL_API_KEY;
  const send = () =>
    fetch(`https://api.firecrawl.dev/v2/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(key && { Authorization: `Bearer ${key}` }) },
      body: JSON.stringify(body),
    }).catch(() => null);
  let response = await send();
  if (response?.status === 429 && key) {
    // With a key the limit is per minute, so a short wait usually clears it.
    await new Promise((done) => setTimeout(done, RETRY_MS));
    response = await send();
  }
  if (response?.status === 429) {
    console.error("firecrawl limit reached", { path, keyed: !!key });
    throw new ConvexError(
      key
        ? "Lots of people are looking right now. Try again in a minute, or paste the text instead."
        : "We've read all the pages we can for now. Paste the text instead.",
    );
  }
  return response;
}

export async function readPage(url: URL, fresh = false): Promise<string> {
  const response = await firecrawl("scrape", {
    url: url.href, formats: ["markdown"], onlyMainContent: true, timeout: 30_000,
    // By default Firecrawl may hand back a copy up to two days old.
    ...(fresh && { maxAge: 0 }),
  });
  const body = response?.ok ? await response.json().catch(() => null) : null;
  const text: unknown = body?.data?.markdown;
  const status = body?.data?.metadata?.statusCode ?? 200;
  if (typeof text !== "string" || !text.trim() || status >= 400) {
    console.error("firecrawl scrape failed", { http: response?.status, page: status });
    throw new ConvexError("We couldn't read that page. Paste its text instead.");
  }
  return text;
}

async function scrape(url: URL, fresh = false) {
  const wrong = FEATURED.find((page) => page.url === url.href)?.wrong ?? [];
  return {
    name: url.hostname.replace(/^(www|helpx?|support|help-centre)\./, ""),
    url: url.href,
    hoops: check(await readPage(url, fresh)).filter((h) => !wrong.includes(h.kind)),
  };
}

/** Finds a company's own cancellation page by name. The player says which one is right. */
export const find = action({
  args: { name: v.string() },
  handler: async (ctx, args): Promise<Found[]> => {
    const name = args.name.trim().slice(0, 60);
    if (name.length < 2) throw new ConvexError("Type the name of a company.");
    const known = await ctx.runMutation(internal.levels.beginFind, { name: plain(name) });
    if (known) return known;
    const wide = await search(`${name} how to cancel subscription or membership`);
    let found = pick(name, wide);
    if (!found.some(saysCancel)) {
      // "How to cancel" blogs can fill the first page, so ask again on the company's own site.
      const own = await search(`site:${ownSite(name, wide)} cancel membership`).catch((error) => {
        if (!found.length) throw error;
        return null;
      });
      // The second look failed, so use the first one's answer but don't keep it.
      if (!own) return found;
      found = pick(name, [...wide, ...own]);
    }
    await ctx.runMutation(internal.levels.endFind, { name: plain(name), found });
    return found;
  },
});

async function search(query: string): Promise<Result[]> {
  const response = await firecrawl("search", { query, limit: 10, sources: [{ type: "web" }] });
  const body = response?.ok ? await response.json().catch(() => null) : null;
  if (!body?.success && !Array.isArray(body?.data?.web)) {
    console.error("firecrawl search failed", { http: response?.status });
    throw new ConvexError("The search didn't work. Paste a link or the text instead.");
  }
  return body.data?.web ?? [];
}

export const beginFind = internalMutation({
  args: { name: v.string() },
  handler: async (ctx, { name }): Promise<Found[] | null> => {
    const last = await ctx.db.query("searches").withIndex("by_name", (q) => q.eq("name", name)).order("desc").first();
    // An empty answer is worth asking again sooner.
    if (last && Date.now() - last.at < (last.found.length ? CACHE_MS : CACHE_MS / 7)) return last.found;
    await spend(ctx, "search");
    return null;
  },
});

/** Run by hand after changing how pages are picked, so old answers aren't kept. */
export const forgetSearches = internalMutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("searches").take(1000);
    for (const row of rows) await ctx.db.delete(row._id);
    return rows.length;
  },
});

export const endFind = internalMutation({
  args: { name: v.string(), found: v.array(v.object({ url: v.string(), site: v.string(), title: v.string() })) },
  handler: async (ctx, args) => {
    const last = await ctx.db.query("searches").withIndex("by_name", (q) => q.eq("name", args.name)).order("desc").first();
    if (last) await ctx.db.patch(last._id, { found: args.found, at: Date.now() });
    else await ctx.db.insert("searches", { ...args, at: Date.now() });
  },
});

export const fromUrl = action({
  args: { url: v.string() },
  handler: async (ctx, args): Promise<string> => {
    const url = cleanUrl(args.url);
    const known = await ctx.runMutation(internal.levels.begin, { url: url.href });
    if (known) return known;

    return ctx.runMutation(internal.levels.store, await scrape(url));
  },
});

/** The text the rules are given, for checking them by eye. Run by hand; see docs/accuracy.md. */
export const textOf = internalAction({ args: { url: v.string() }, handler: (_ctx, { url }) => readPage(new URL(url)) });

/** Spreads the daily reading out, one page every 20 seconds. */
export const readAll = internalMutation({
  args: {},
  handler: async (ctx) => {
    for (const [i, { url }] of FEATURED.entries()) await ctx.scheduler.runAfter(i * 20_000, internal.levels.readAgain, { url });
    await ctx.scheduler.runAfter(FEATURED.length * 20_000 + 90_000, internal.levels.checkIn, { since: Date.now() });
  },
});

/** Tells Sentry whether every page was read, so a bad day, or a day that never ran, sends a warning. */
export const checkIn = internalAction({
  args: { since: v.number() },
  handler: async (ctx, { since }): Promise<string> => {
    const unread: string[] = await ctx.runQuery(internal.levels.unread, { since });
    const status = unread.length ? "error" : "ok";
    const dsn = process.env.SENTRY_DSN;
    if (!dsn) return `${status}, nobody to tell`;
    const response = await fetch(checkInUrl(dsn, "read-the-real-pages"), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      // The schedule here matches crons.ts. Sentry sets the monitor up from the first one it gets.
      body: JSON.stringify({ status, monitor_config: { schedule: { type: "crontab", value: "17 9 * * *" }, timezone: "UTC", checkin_margin: 30 } }),
    }).catch(() => null);
    if (!response?.ok) console.error("check-in not accepted", { http: response?.status });
    return `${status}, ${response?.ok ? "told Sentry" : "Sentry didn't answer"}`;
  },
});

export const unread = internalQuery({
  args: { since: v.number() },
  handler: async (ctx, { since }) => {
    const urls: string[] = [];
    for (const { url } of FEATURED) {
      const row = await ctx.db.query("levels").withIndex("by_url", (q) => q.eq("url", url)).order("desc").first();
      if (!row || (row.checkedAt ?? row.readAt) < since) urls.push(url);
    }
    return urls;
  },
});

/** A page that can't be read today keeps its last good reading, with that reading's date. */
export const readAgain = internalAction({
  args: { url: v.string() },
  handler: async (ctx, { url }): Promise<string> => {
    try {
      return await ctx.runMutation(internal.levels.record, await scrape(new URL(url), true));
    } catch (error) {
      console.error("daily reading failed", { site: new URL(url).hostname, why: error instanceof ConvexError ? error.data : "error" });
      return "failed";
    }
  },
});

const same = (a: { kind: string; quote: string }[], b: { kind: string; quote: string }[]) =>
  JSON.stringify(a.map((h) => [h.kind, h.quote])) === JSON.stringify(b.map((h) => [h.kind, h.quote]));

export const record = internalMutation({
  args: { name: v.string(), url: v.string(), hoops: v.array(hoop) },
  handler: async (ctx, page) => {
    const last = await ctx.db.query("levels").withIndex("by_url", (q) => q.eq("url", page.url)).order("desc").first();
    if (last && last.rules === RULES_VERSION && same(last.hoops, page.hoops)) {
      await ctx.db.patch(last._id, { checkedAt: Date.now(), checks: (last.checks ?? 1) + 1 });
      return "unchanged";
    }
    await save(ctx, { ...page, hoops: page.hoops as Hoop[], source: "url" });
    return last && last.rules === RULES_VERSION ? "changed" : "first reading";
  },
});

/** Every reading of a page by the current rules, newest first, and what moved between them. */
export const history = query({
  args: { url: v.string() },
  handler: async (ctx, { url }) => {
    const rows = await ctx.db.query("levels").withIndex("by_url", (q) => q.eq("url", url)).order("desc").take(30);
    const ours = rows.filter((row) => row.rules === RULES_VERSION);
    return {
      latest: ours[0]?.slug ?? null,
      since: ours.at(-1)?.readAt ?? null,
      checkedAt: ours[0] ? (ours[0].checkedAt ?? ours[0].readAt) : null,
      times: ours.reduce((n, row) => n + (row.checks ?? 1), 0),
      changes: ours.slice(0, -1).map((row, i) => {
        const before = ours[i + 1].hoops;
        const quotes = (list: typeof before) => new Set(list.map((h) => h.quote));
        return {
          at: row.readAt,
          added: row.hoops.filter((h) => !quotes(before).has(h.quote)),
          dropped: before.filter((h) => !quotes(row.hoops).has(h.quote)),
        };
      }),
    };
  },
});

export function code(length: number) {
  const letters = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length }, () => letters[Math.floor(Math.random() * letters.length)]).join("");
}
