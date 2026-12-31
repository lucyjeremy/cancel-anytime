import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const hoop = v.object({ kind: v.string(), quote: v.string() });
export const gate = v.object({
  kind: v.string(),
  title: v.string(),
  body: v.string(),
  quote: v.optional(v.string()),
  hoop: v.optional(v.string()),
  options: v.optional(v.array(v.object({ id: v.string(), label: v.string(), loud: v.boolean() }))),
  phrase: v.optional(v.string()),
  holdMs: v.optional(v.number()),
  trick: v.optional(v.string()),
  answer: v.string(),
});

export default defineSchema({
  /** Levels made from a real page or pasted text. Samples live in code. */
  levels: defineTable({
    slug: v.string(),
    name: v.string(),
    source: v.union(v.literal("url"), v.literal("text")),
    url: v.optional(v.string()),
    hoops: v.array(hoop),
    readAt: v.number(),
    /** RULES_VERSION when it was read. */
    rules: v.optional(v.number()),
    /** Later readings that found the same thing. A different finding gets its own row. */
    checkedAt: v.optional(v.number()),
    checks: v.optional(v.number()),
  })
    .index("by_slug", ["slug"])
    .index("by_url", ["url", "readAt"]),

  runs: defineTable({
    level: v.string(),
    levelName: v.string(),
    player: v.string(),
    seed: v.number(),
    status: v.union(v.literal("running"), v.literal("escaped"), v.literal("charged")),
    gates: v.array(gate),
    step: v.number(),
    wrong: v.number(),
    startAt: v.number(),
    deadline: v.number(),
    holdAt: v.optional(v.number()),
    /** What Greg heard last: his verdict and the word that did it. Never the recording. */
    heard: v.optional(v.object({ verdict: v.string(), word: v.string(), reply: v.string(), times: v.number(), yeses: v.number() })),
    /** The scheduled charge. Escaping cancels it. */
    chargeId: v.optional(v.id("_scheduled_functions")),
    endedAt: v.optional(v.number()),
    /** When the bill was sent as a notification, and when a browser said it had shown it. */
    billSentAt: v.optional(v.number()),
    billShownAt: v.optional(v.number()),
    ms: v.optional(v.number()),
    race: v.optional(v.id("races")),
  })
    .index("by_status_and_startAt", ["status", "startAt"])
    .index("by_endedAt", ["endedAt"])
    .index("by_level_status_ms", ["level", "status", "ms"]),

  /**
   * Sharded counters. "in" counts runs started, "out" counts runs finished and
   * how many were charged (trapped), and the rest count trouble at each gate.
   */
  tallies: defineTable({
    key: v.string(),
    shard: v.number(),
    seen: v.number(),
    wrong: v.number(),
    trapped: v.number(),
  }).index("by_key_and_shard", ["key", "shard"]),

  /** Where to send the bill for one run, kept only until that run ends. */
  bells: defineTable({ run: v.id("runs"), endpoint: v.string(), p256dh: v.string(), auth: v.string() }).index("by_run", ["run"]),

  /** Which pages a company search led to, so asking again is instant and costs nothing. */
  searches: defineTable({
    name: v.string(),
    found: v.array(v.object({ url: v.string(), site: v.string(), title: v.string() })),
    at: v.number(),
  }).index("by_name", ["name"]),

  /** Greg's lines, spoken once by AssemblyAI and kept. */
  clips: defineTable({ text: v.string(), file: v.id("_storage") }).index("by_text", ["text"]),

  races: defineTable({
    code: v.string(),
    level: v.string(),
    seed: v.number(),
    startAt: v.optional(v.number()),
  }).index("by_code", ["code"]),

  racers: defineTable({
    race: v.id("races"),
    key: v.string(),
    player: v.string(),
    host: v.boolean(),
    run: v.optional(v.id("runs")),
  }).index("by_race_and_key", ["race", "key"]),
});
