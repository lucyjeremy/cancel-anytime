# Cancel Anytime

**Joining takes one click. You have 60 seconds to get out. If you don't, the server charges you $49.99, even if
you close the tab.**

Play it: **https://usable-ocelot-345.convex.site** (pretend money, no sign-up)

Watch it: **[58 seconds, with sound](https://usable-ocelot-345.convex.site/demo.mp4)**

![Someone closes the tab. One minute later the front page says: While you were out, charged $49.99](docs/closed-tab.gif)

![The front page, with Greg from Retention at the door](docs/home.png)

## Try it in 60 seconds

1. Press **Start cancelling**, then **Prove it**, and close the tab. A minute later the bill arrives as a
   notification. If your browser won't allow that, come back to the front page and it's waiting there.
2. Start again with your voice. When Greg from Retention asks "You're calling about your membership, yeah?",
   answer him out loud. If you say yes, you've renewed.
3. When it stamps **CANCELLED**, look at the clock.
4. Type a company you pay for. It finds that company's own cancellation page and turns it into a level.
5. Open a race link in two tabs.

## What each part does

| | Its job in the game | What breaks without it | Where |
| --- | --- | --- | --- |
| **Convex** | Books the charge as a scheduled function the moment you join. Judges every step, runs live races, counts, rereads pages daily, serves the site | There is no game. The joke is that the server doesn't need you there | `convex/runs.ts`, `convex/races.ts`, `convex/crons.ts` |
| **Firecrawl** | Finds a company's cancellation page by name, reads it, and rereads the featured ones every day | Only made-up companies are left | `convex/levels.ts`, `convex/lib/pick.ts` |
| **AssemblyAI** | Hears what you say to Greg, on the server, in about a quarter of a second. Also gives Greg his voice | You type to a mumbling Greg instead | `convex/voice.ts` |
| **Sentry** | Browser errors, how long each answer takes, and a warning if the daily reading fails or never runs | We find out later | `src/report.ts`, `convex/levels.ts` |

All four are on in the live copy. Sentry hears what broke, not whose game it was: a browser test reads every report to check.

## How it works

**The charge doesn't need you.** Joining calls `ctx.scheduler.runAt` for 60 seconds later. Only the server can
cancel it, and only after your last right answer. If you asked for proof, the same mutation that charges you
sends one Web Push message and forgets your address. Endpoints are checked against the browser makers' own push
services, so nobody can point it somewhere else.

**The server judges everything.** The browser is never told which option is right. The phone queue is timed by
the server. Over 4,000 layouts of each button step, no fixed habit (biggest, smallest, first, last) was
right 60% of the time.

**Greg is a word list.** `convex/lib/greg.ts` looks for "yes" and its friends, and any of them renews you, even
in "yes, I want to cancel". Spoken and typed answers go through the same function. If AssemblyAI is less than 80%
sure it heard a yes, it doesn't count. Recordings aren't stored. He judged 37 of 40 spoken lines as expected and
caught all ten yeses. [How we measured](docs/voice.md).

**Real companies are treated fairly.** A level built from a real page contains only steps that page describes,
each with its sentence, plus one closing button marked as ours. Signing in isn't counted against anyone. If
nothing is in the way, it says so: *They let you go.* Fake endings and pop-ups are kept for the made-up companies.

**No AI reads the pages, and we measured how wrong the rules are.** On 11 pages they had never seen, they found
32 of 45 hoops and got 4 wrong. [Method and every mistake](docs/accuracy.md).

## Are the tactics real?

- Consumer agencies from 26 countries checked 642 subscription sites and apps in 2024. 75.7% used at least one
  dark pattern. ([FTC](https://www.ftc.gov/news-events/news/press-releases/2024/07/ftc-icpen-gpen-announce-results-review-use-dark-patterns-affecting-subscription-services-privacy))
- Amazon agreed to pay $2.5 billion in 2025 over how it signed people up for Prime and how hard it was to leave.
  It did not admit wrongdoing. ([FTC](https://www.ftc.gov/news-events/news/press-releases/2025/09/ftc-secures-historic-25-billion-settlement-against-amazon))
- Researchers who recorded news sites' sign-up and cancellation in five places found the "roach motel", easy in
  and hard out, in all of them. ([CHI 2024](https://arxiv.org/abs/2309.17145))

## The closest things to it

- **User Inyerface** is a game about a terrible form. It has no clock that outlives the page and no real companies.
- **Free Until**, also in Build Break, tests how hard it is to get in to "free" tools. This is about getting out.
- Directories of cancellation links tell you where to go. This shows you what's waiting there.

## What it can't do

- It doesn't cancel anything. Real pages come with a checklist of their own sentences and a link.
- The rules miss about a third of the hoops on a page they haven't met.
- Notifications need permission, and iPhones only allow them for sites added to the home screen.
- A script can play well. Best times aren't proof of a person.

## Run it

```bash
npm install
npx convex dev        # terminal 1: signs you in and creates a dev deployment
npm run dev           # terminal 2
npm test              # the rules, runs, races, Greg, notifications and page reading
npm run e2e           # plays it in Chromium, with a pretend microphone; needs Playwright
```

`npm run e2e` runs the real functions in `convex/` on a local simulator. `LIVE=https://… npm run e2e` plays a
deployed copy.

Optional, on the Convex deployment (`npx convex env set NAME`):

- `SENTRY_DSN` tells Sentry each day whether the real pages were read (the same key as `VITE_SENTRY_DSN`).
- `ASSEMBLYAI_API_KEY` lets Greg hear. `npm run record-greg` then records his lines once.
- `FIRECRAWL_API_KEY` lifts the daily cap on reading pages.
- `VAPID_PUBLIC_KEY` and `VAPID_PRIVATE_KEY` switch on **Prove it** (`npx web-push generate-vapid-keys`).

`npm run deploy` publishes the backend and the site together. Built for [Build Break](https://buildbreak.sh). MIT.
