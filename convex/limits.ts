import { HOUR, MINUTE, RateLimiter } from "@convex-dev/rate-limiter";
import { components } from "./_generated/api";

/** Global caps. There are no accounts, so a per-visitor key could be faked. */
export const limits = new RateLimiter(components.rateLimiter, {
  start: { kind: "token bucket", rate: 300, period: MINUTE, capacity: 300 },
  readText: { kind: "token bucket", rate: 60, period: MINUTE, capacity: 60 },
  readUrl: { kind: "token bucket", rate: 40, period: HOUR, capacity: 20 },
});
