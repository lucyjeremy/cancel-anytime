# Hackathon log

- **Project:** Cancel Anytime
- **Event:** Build Break
- **What it does:** A game where you have 60 seconds to cancel a subscription before the server charges you pretend money, with levels built from real cancellation pages.
- **Live app:** https://usable-ocelot-345.convex.site
- **Repo:** https://github.com/lucyjeremy/cancel-anytime
- **Frontend:** Convex static hosting
- **Convex deployment:** https://usable-ocelot-345.convex.cloud
- **Components:** @convex-dev/static-hosting, @convex-dev/rate-limiter
- **Partner stack:** convex, firecrawl, sentry
- **Convex features:** schema, indexes, queries, mutations, actions, scheduled functions, realtime queries
- **Auth:** none
- **AI models:** none
- **Started:** 2026-12-31T12:34:45Z
- **Last updated:** 2026-12-31T13:38:44Z

## Partner evidence

- **Convex:** runs, scheduled charges, races, public ledger, rate limits, site hosting (`convex/runs.ts`, `convex/races.ts`, `convex/office.ts`, `convex/convex.config.ts`)
- **Firecrawl:** reads a cancellation page into text for the rule engine; works without a key up to a daily cap, and `FIRECRAWL_API_KEY` lifts it (`convex/levels.ts`)
- **Sentry:** browser errors, page reads that fail, and a span per answer, off until `VITE_SENTRY_DSN` is set (`src/main.tsx`, `src/Run.tsx`, `src/Home.tsx`)

## Log

### 2026-12-31 - 64d0461
A run books its own charge with a scheduled mutation, and escaping cancels it. The server holds every
answer and times the phone queue (`convex/runs.ts`). Races give everyone the same seeded steps
(`convex/races.ts`). A rule engine finds hoops in a cancellation page and quotes the sentence behind each
one (`convex/lib/policy.ts`), fed by Firecrawl or pasted text (`convex/levels.ts`). The public ledger shows
who is inside and where people get stuck (`convex/office.ts`). Tested on a local simulator, not yet on a
Convex deployment.

### 2026-12-31 - 6df0c74
Deployed to Convex with static hosting and played the live site in a browser: a win, a server charge, a
pasted policy, a two-person race, and a keyboard-only run (`tests/e2e/play.mjs`). The live race showed the
first step for a moment before the countdown, so pages now sync with the server clock before a run starts
(`src/util.ts`, `src/Run.tsx`).

### 2026-12-31 - d201b36
Read real cancellation pages through Firecrawl and fixed what the rules got wrong: curly apostrophes, "we don't
charge a fee", numbered steps under a heading, and sentences about changing a plan (`convex/lib/policy.ts`,
`tests/policy.test.ts`). Five pages picked by hand are now playable from the home page
(`convex/lib/featured.ts`). Races rank finishers and can be run again (`convex/races.ts`, `src/Race.tsx`). The
phone queue also works with a single tap (`src/Run.tsx`). A burst of simultaneous starts on the live site hit
write conflicts, so the counters and the shared limit are sharded, and each address has its own allowance
(`convex/limits.ts`, `convex/runs.ts`).
