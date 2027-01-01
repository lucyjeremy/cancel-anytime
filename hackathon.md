# Hackathon log

- **Project:** Cancel Anytime
- **Event:** Build Break
- **What it does:** A game where joining takes one click and you have 60 seconds to cancel before the server charges you pretend money, even if you close the tab. Levels can be built from real cancellation pages.
- **Live app:** https://usable-ocelot-345.convex.site
- **Repo:** https://github.com/lucyjeremy/cancel-anytime
- **Frontend:** Convex static hosting
- **Convex deployment:** https://usable-ocelot-345.convex.cloud
- **Components:** @convex-dev/static-hosting, @convex-dev/rate-limiter
- **Partner stack:** convex, firecrawl, assemblyai, sentry
- **Convex features:** schema, indexes, queries, mutations, actions, Node actions, scheduled functions, crons, file storage, realtime queries
- **Auth:** none
- **AI models:** universal-3-5-pro (AssemblyAI speech to text) and AssemblyAI text to speech. No model decides anything in the game.
- **Started:** 2026-12-31T12:34:45Z
- **Last updated:** 2027-01-01T02:15:24Z

## Partner evidence

- **Convex:** runs, scheduled charges, races, public ledger, rate limits, site hosting (`convex/runs.ts`, `convex/races.ts`, `convex/office.ts`, `convex/convex.config.ts`)
- **Firecrawl:** finds a company's own cancellation page by name, reads it, and rereads five featured pages daily; works without a key up to a daily cap, and `FIRECRAWL_API_KEY` lifts it (`convex/levels.ts`, `convex/lib/pick.ts`, `convex/crons.ts`)
- **AssemblyAI:** transcribes what players say to Greg, on the server, and speaks his lines; live since 2026-12-31 (`convex/voice.ts`, `src/mic.ts`, `src/Greg.tsx`)
- **Sentry:** browser errors, page reads that fail, a span per answer, and a daily check-in that says whether the real pages were read; live since 2027-01-01 (`src/report.ts`, `src/Run.tsx`, `src/Home.tsx`, `convex/levels.ts`)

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

### 2026-12-31 - d2ceaf1
Made the closed tab pay off. The browser remembers your runs and the front page greets you with the charge
(`src/account.ts`, `runs.account`). "Prove it" sends the bill as a Web Push notification from the mutation that
charges you, to browser push services only (`convex/bells.ts`, `convex/bill.ts`, `public/sw.js`). Not yet seen
arriving on a real device.

Greg from Retention now answers the phone, and "yes" renews you (`convex/lib/greg.ts`). Typed answers are live.
The spoken route through AssemblyAI is built and tested with a pretend microphone and a stand-in service
(`convex/voice.ts`, `src/mic.ts`), and stays hidden until a key is set.

Firecrawl search finds a company's page by name, and a cron rereads the featured pages daily. Levels from real
pages lost their padding: every step has its sentence, except one closing button marked as ours
(`convex/lib/gates.ts`). Tested the rules on pages they had never seen: 34 of 58 hoops found with 6 wrong, then
37 of 55 with 9 wrong after a round of fixes (`docs/accuracy.md`). That testing used up Firecrawl's daily
allowance without a key, so reading new pages was down for the rest of the day.

### 2026-12-31 - 1a58e4f
"Prove it" worked on a real computer: Chrome on Windows, with the game's window closed. The charge fired 60
seconds after the start, and the browser reported showing the bill 5 seconds later. The browser now sends that
report itself (`public/sw.js`, `bells.shown`), so a bill that was sent but never shown can be told apart. If the
whole browser is closed, the bill waits up to a day for it to open again (`convex/bill.ts`).

### 2026-12-31 - 3eead72
Greg can hear. AssemblyAI's key went in, his 14 lines were recorded with its text-to-speech (`voice.recordGreg`), and
players can start with their voice. Before he heard anything we committed 40 lines and the verdict each should
get: 37 came out as expected, all ten yeses were caught and nobody was renewed by mistake. A spoken answer comes
back in about 0.25 seconds (`docs/voice.md`). Testing also found that "I don't want to stay" counted as staying,
which is fixed (`convex/lib/greg.ts`).

### 2026-12-31 - working tree
Made a 58-second video from the live site: a spoken "yes" that renews the plan, the false ending, the closed tab,
a real company's page and a two-phone race. The player's voice and Greg's are synthetic, and the call went
through AssemblyAI for real. Recording it showed the start button sliding when Greg's speech bubble grew, now
fixed (`src/style.css`). Players can also switch to the microphone in the middle of a call (`src/Greg.tsx`).

### 2026-12-31 - 129a8b4
Firecrawl's key is in. Looking up companies by name on the live site showed how often it came back empty, so the
search now looks a second time on the company's own site, understands "deactivate", skips blogs, sign-in screens
and forum threads, and remembers its answers for a week (`convex/lib/pick.ts`, `convex/levels.ts`). Sky, Shopify,
Instacart and BarkBox went from nothing to their own page. Planet Fitness and Equinox still
find nothing: their rules sit inside general FAQs, where ours would quote the wrong sentence.

Read the five front-page companies by eye against the rules and left out three wrong findings. Then froze the
rules and tried 11 companies they had never met: 32 of 45 hoops found, 4 wrong (`docs/accuracy.md`).

### 2027-01-01 - 029959b
Got Sentry ready to switch on, and looked at what it would send before sending anything. Reports would have
carried the address of a player's run, the page that linked here and a request to note the visitor's IP address.
All three are now left out (`src/report.ts`), and a browser test reads every report to keep it that way. The
daily reading of real pages now checks in, so a day that fails or never runs sends a warning (`levels.checkIn`).
Not on yet: it waits for a key.

### 2027-01-01 - f3e48f6
Sentry is on. Before letting it run we played the live site and read everything it tried to send: no run address,
no linking page, and the visitor's IP address marked as not to be noted. The server's first check-in on the daily
reading was accepted (`levels.checkIn`). The front page tells players about it (`src/Home.tsx`).
