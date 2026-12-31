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
- **Last updated:** 2026-12-31T13:10:50Z

## Partner evidence

- **Convex:** runs, scheduled charges, races, public ledger, rate limits, site hosting (`convex/runs.ts`, `convex/races.ts`, `convex/office.ts`, `convex/convex.config.ts`)
- **Firecrawl:** reads a cancellation page into text for the rule engine; needs `FIRECRAWL_API_KEY` on the deployment, and pasting text works without it (`convex/levels.ts`)
- **Sentry:** browser error capture and performance tracing, off until `VITE_SENTRY_DSN` is set (`src/main.tsx`)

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
(`src/util.ts`, `src/Run.tsx`). Reading links through Firecrawl is not switched on yet.
