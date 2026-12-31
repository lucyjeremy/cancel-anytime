# Cancel Anytime

You have 60 seconds to cancel a subscription. If you don't, the server charges you $49.99, even if you
close the tab.

The money is pretend and the three house companies are made up. The tactics are real: hidden links, phone
queues, retention offers, double negatives, guilt trips.

![Home page](docs/home.png)

**Play it: https://usable-ocelot-345.convex.site**

## What you can do

- **Play in one click.** No account. Pick a company and get out.
- **Race up to 7 friends.** Everyone gets the same steps with the same traps, live. Two tabs work too.
- **Bring a real cancellation page.** Give it a link or paste the text. It looks for 14 kinds of hoop, quotes
  the sentence behind each one, and builds a level from them. Steps it adds itself say so.
- **Read the ledger.** Who is inside now, who got charged, and which step beats people most.

## How it works

**The charge is a scheduled function.** Starting a run books a Convex mutation for 60 seconds later
(`createRun` in `convex/runs.ts`). Escaping cancels it. Nothing in the browser can.

**The server judges every step.** The browser is never told which option is right. The phone queue is timed by
the server, so a script can't claim it held on. A wrong answer sends you back a step with
reshuffled options.

**No AI reads the policy.** `convex/lib/policy.ts` is a list of named rules. Each one keeps the sentence that
triggered it and has exceptions, so "there is no cancellation fee" doesn't count as a fee. The tests include
sentences real pages got wrong at first. Rules can still miss things, and the level page says so.

**The home page can't be vandalised.** Names that visitors type stay on their own levels. The real pages it
features are picked by hand in `convex/lib/featured.ts`.

| Used | For |
| --- | --- |
| Convex | Runs, scheduled charges, live races, the ledger, rate limits, hosting |
| Firecrawl | Reading a cancellation page into text (`convex/levels.ts`) |
| Sentry | Browser errors, page reads that fail, and how long each answer takes, on when a DSN is set (`src/main.tsx`, `src/Run.tsx`) |

## Run it

```bash
npm install
npx convex dev        # terminal 1: signs you in and creates a dev deployment
npm run dev           # terminal 2
```

Reading links works without a Firecrawl key, up to a small daily cap. For more, set one with
`npx convex env set FIRECRAWL_API_KEY`. Pasting text always works.

```bash
npm test              # rules, runs, races and levels on convex-test
npm run e2e           # plays the game in Chromium; needs Playwright
```

`npm run e2e` runs the real functions in `convex/` on a local simulator, not on a Convex deployment.

## Deploy

`npm run deploy` publishes the backend and the site together. Pushing to `main` does the same through GitHub
Actions once the `CONVEX_DEPLOY_KEY` repository secret exists.

Built for [Build Break](https://buildbreak.sh). The build log is in [hackathon.md](hackathon.md). MIT licensed.
