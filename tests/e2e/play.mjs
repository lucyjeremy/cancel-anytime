/**
 * Plays the game in a real browser against the real convex/ functions.
 *   npm run e2e                         needs Playwright and a Chromium
 *   LIVE=https://… npm run e2e          plays a deployed copy instead
 * Screenshots land in $SHOTS when it is set. ONLY="out loud" plays just the scenarios with that in their name.
 */
import { spawn, execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { createServer } from "node:http";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
let playwright;
try { playwright = require("playwright"); }
catch { playwright = require(execFileSync("npm", ["root", "-g"]).toString().trim() + "/playwright"); }

const live = process.env.LIVE;
const bin = (name) => `node_modules/.bin/${name}`;
if (!live) execFileSync(bin("vite"), ["build", "--mode", "e2e", "--outDir", "dist/e2e", "--logLevel", "warn"], {
  stdio: "inherit", env: { ...process.env, VITE_SENTRY_DSN: "http://public@127.0.0.1:4312/1" },
});
const kids = live ? [] : [
  spawn(bin("vitest"), ["run", "--config", "tests/e2e/vitest.config.ts"], { stdio: "ignore" }),
  spawn(bin("vite"), ["preview", "--outDir", "dist/e2e", "--port", "4311", "--strictPort", "--host", "127.0.0.1"], { stdio: "ignore" }),
];
const base = live ?? "http://127.0.0.1:4311";
// Stands in for Sentry. A real server, because reports sent while leaving a page can't be caught in the browser.
const reports = [];
const sentry = createServer(async (req, res) => {
  const parts = [];
  try { for await (const part of req) parts.push(part); } catch { return; } // the page left part-way
  reports.push(Buffer.concat(parts).toString());
  res.writeHead(200, { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*" }).end("{}");
});
if (!live) sentry.listen(4312, "127.0.0.1");
const up = async (url) => {
  for (let i = 0; i < 100; i++) {
    if (await fetch(url).then(() => true, () => false)) return;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`${url} did not start`);
};

const RIGHT = new RegExp(`^(${[
  "End membership", "Leave [A-Z].*", "Stop my plan", "Close my account", ".*Continue cancelling", "Skip this and cancel",
  "Decline offer and keep cancelling", "No deal\\. Cancel me", "Cancel at full price", "Keep cancelling", "Leave anyway",
  "(Yes|No)\\. I am leaving", "Yes, cancel .*", "Cancel, and I feel fine", "\\d+ (Open|Available|Free)",
  "\\*Not final until you confirm\\. Confirm", "Confirm", "Cancel",
].join("|")})$`);

async function solve(page) {
  const step = await page.locator(".gatehead span").nth(1).innerText();
  if (await page.locator(".call").count()) {
    await page.getByLabel("Your answer").fill("I want to cancel");
    await page.getByRole("button", { name: "Say it", exact: true }).click();
  } else if (await page.locator(".hold").count()) {
    await page.locator(".hold").hover();
    await page.mouse.down();
  } else if (await page.locator(".gate .phrase").count()) {
    await page.getByLabel("Your letter").fill(await page.locator(".phrase").innerText());
    await page.getByRole("button", { name: "Post letter" }).click();
  } else {
    // "Leave a review" is a decoy that looks right.
    const right = page.locator(".options button").filter({ hasText: RIGHT }).filter({ hasNotText: "Leave a review" });
    assert.equal(await right.count(), 1, `one right answer at ${step}`);
    // A slip may slide over the button first.
    await right.click({ timeout: 700 }).catch(async () => {
      await page.getByRole("button", { name: "Close this and carry on" }).click();
      await right.click();
    });
  }
  await page.waitForFunction((s) => document.querySelectorAll(".gatehead span")[1]?.textContent !== s, step, { timeout: 9000 });
  await page.mouse.up();
}
async function escape(page, shot) {
  await page.locator(".gatehead").waitFor();
  while (await page.locator(".gatehead").count()) {
    await shot?.(await page.locator(".gate").getAttribute("class"));
    await solve(page);
  }
  assert.match(await page.locator(".stamp").innerText(), /Cancelled\. Really|They let you go/i);
}

let failed = false;
const browser = await playwright.chromium.launch({
  // A pretend microphone that beeps, so recording can be tested.
  args: ["--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
  ...(live && process.env.HTTPS_PROXY && { proxy: { server: process.env.HTTPS_PROXY } }),
});
try {
  if (!live) await Promise.all([up("http://127.0.0.1:4310"), up(base)]);
  const problems = [];
  const open = async (options = {}) => {
    const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, ...options });
    // Playing a live copy shouldn't fill its problem reports.
    await context.route(/^https:\/\/[^/]+\.sentry\.io\//, (route) => route.fulfill({ status: 200, body: "{}", headers: { "Access-Control-Allow-Origin": "*" } }));
    const page = await context.newPage();
    page.on("pageerror", (e) => /on purpose|^Object$/.test(String(e)) || problems.push(String(e)));
    page.on("console", (m) => m.type() === "error" && problems.push(m.text()));
    return page;
  };
  const snap = (page, name) => process.env.SHOTS && page.screenshot({ path: `${process.env.SHOTS}/${name}.png`, fullPage: true });
  const fits = async (page) => assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `sideways scroll at ${page.url()}`);
  const phone = { viewport: { width: 375, height: 740 }, hasTouch: true, isMobile: true };

  const flows = {
    async "win on desktop, after letting go of the phone too soon"() {
      const page = await open();
      await page.goto(base);
      await page.getByRole("button", { name: "Start cancelling" }).click();
      await page.locator(".hold").click(); // too short: nothing happens
      assert.match(await page.locator(".gatehead").innerText(), /Step 1 of/);
      await escape(page, (c) => snap(page, `desk-${c.split("at-").pop()}`));
      await snap(page, "desk-won");
      assert.match(await page.locator(".bill .total").innerText(), /\$0\.00/);
      assert.equal(await page.evaluate(() => document.activeElement.tagName), "H1", "focus lands on the result");
      await page.getByText("No real subscription was cancelled").waitFor();
    },
    async "phone: wrong answer sends you back, then the server charges you"() {
      const page = await open(phone);
      await page.goto(base);
      await page.locator(".choice", { hasText: "Noodle Crate" }).click();
      await fits(page);
      await page.getByRole("button", { name: "Start cancelling" }).click();
      await solve(page);
      await page.locator(".options button").filter({ hasNotText: RIGHT }).first().click();
      await page.getByText("Welcome back!").waitFor();
      await snap(page, "phone-back");
      assert.match(await page.locator(".gatehead").innerText(), /Step 1 of/);
      while (await page.locator(".gatehead").count()) {
        const c = await page.locator(".gate").getAttribute("class");
        await fits(page);
        if (c.includes("at-letter") || c.includes("at-confirm") || c.includes("at-shame")) break;
        await solve(page);
      }
      await snap(page, "phone-shame");
      await page.getByText("Thank you for staying").waitFor({ timeout: 65_000 });
      await fits(page);
      await snap(page, "phone-charged");
      assert.equal(await page.locator(".bill .total dd").innerText(), "$49.99");
      await page.goto(base);
      await page.locator(".choice").first().waitFor();
      await fits(page);
      await snap(page, "phone-home");
      const desk = await open();
      await desk.goto(base);
      await desk.locator(".choice").first().waitFor();
      await snap(desk, "desk-home");
    },
    async "pasted policy becomes a level"() {
      const page = await open(phone);
      await page.goto(base);
      await page.getByRole("button", { name: "Paste the text instead" }).click();
      await page.getByLabel("What is it?").fill("My gym");
      await page.getByLabel("Cancellation policy").fill("To cancel, visit the front desk of your home club.\nAn early termination fee applies if you cancel in the first year.");
      await page.getByRole("button", { name: "Find the hoops" }).click();
      await page.getByText("2 hoops found").waitFor();
      await fits(page);
      await snap(page, "phone-level");
      await page.getByRole("button", { name: "Start cancelling" }).click();
      await escape(page, (c) => snap(page, `phone-${c.split("at-").pop()}`));
    },
    async "two people race"() {
      const [a, b] = await Promise.all([open(), open(phone)]);
      await a.goto(`${base}/s/morning-crumb`);
      await a.getByRole("button", { name: "Race friends" }).click();
      await a.waitForURL(/race/);
      await b.goto(a.url());
      await a.getByRole("button", { name: "Start for all 2" }).waitFor();
      await snap(a, "desk-race-lobby");
      await a.getByRole("button", { name: "Start for all 2" }).click();
      await b.getByText("Pens ready").waitFor();
      assert.equal(await b.locator(".gatehead").count(), 0, "no peeking before the start");
      await a.locator(".gatehead").waitFor();
      await solve(a);
      await b.locator(".racers .num", { hasText: "1/" }).waitFor();
      await snap(b, "phone-race");
      await Promise.all([escape(a), escape(b)]);
      await a.waitForFunction(() => document.querySelectorAll(".racers i.escaped").length === 2);
      await a.locator(".racers li").first().getByText("1st").waitFor();
      await snap(a, "desk-race-won");
      await a.getByRole("button", { name: "Race again" }).click();
      await b.getByText("Pens ready").waitFor();
      await b.locator(".gatehead").waitFor();
    },
    async "two tabs in one browser are two racers"() {
      const page = await open();
      await page.goto(`${base}/s/flexhaus`);
      await page.getByRole("button", { name: "Race friends" }).click();
      await page.waitForURL(/race/);
      const tab = await page.context().newPage();
      await tab.goto(page.url());
      await page.getByRole("button", { name: "Start for all 2" }).waitFor();
    },
    async "one tap holds the phone for you"() {
      const page = await open(phone);
      await page.goto(`${base}/s/flexhaus`);
      await page.getByRole("button", { name: "Start cancelling" }).click();
      await page.getByRole("button", { name: "Can't hold? Tap once instead" }).evaluate((b) => b.click());
      await page.getByText("Step 2 of").waitFor({ timeout: 9000 });
    },
    async "closing the tab doesn't cancel anything, and the bill finds you"() {
      const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
      const page = await context.newPage();
      await page.goto(base);
      await page.getByRole("button", { name: "Start cancelling" }).click();
      await page.locator(".gatehead").waitFor();
      await page.close();
      const later = await context.newPage();
      await later.goto(base);
      await later.getByText("You're still inside Flexhaus Gym").waitFor();
      await snap(later, "desk-still-inside");
      await later.getByText("While you were out").waitFor({ timeout: 65_000 });
      assert.match(await later.locator(".away").innerText(), /You walked out on Flexhaus Gym with 5\d\.\ds to go/);
      await snap(later, "desk-while-out");
      await later.getByRole("button", { name: "Fine, keep it" }).click();
      await later.locator(".away").waitFor({ state: "detached" });
    },
    async "talking to Greg out loud"() {
      if (live) return; // needs a voice; see docs/voice.md
      const page = await open({ permissions: ["microphone"] });
      await page.goto(base);
      await page.getByRole("button", { name: "Start with your voice" }).click();
      const talk = async () => {
        await solve(page); // the queue
        await page.locator(".talk").hover();
        await page.waitForTimeout(300);
        await page.mouse.down();
        await page.getByText("Listening. Let go to send").waitFor();
        await page.waitForTimeout(1100);
        await page.mouse.up();
      };
      await talk();
      await page.getByText("Greg heard “yes”. That renews your plan.").waitFor({ timeout: 8000 }).catch(async (error) => {
        throw new Error(`${error.message}\nThe page said:\n${await page.locator("main").innerText()}`);
      });
      await snap(page, "desk-said-yes");
      await talk();
      await page.getByText("Step 3 of").waitFor();
    },
    async "switching to the microphone in the middle of a call"() {
      if (live) return;
      const page = await open({ permissions: ["microphone"] });
      await page.goto(base);
      await page.getByRole("button", { name: "Start cancelling" }).click();
      await solve(page);
      await page.getByRole("button", { name: "Say it out loud" }).click();
      await page.getByRole("button", { name: "Hold to talk" }).waitFor();
      await page.getByRole("button", { name: "Type it instead" }).click();
      await page.getByLabel("Your answer").waitFor();
    },
    async "a problem report says what broke, not whose game it was"() {
      if (live) return; // it would crash a page on purpose
      const page = await open();
      await page.goto(base, { referer: "https://short.example/someones-race" });
      await page.getByRole("button", { name: "Start cancelling" }).click();
      await page.locator(".gatehead").waitFor();
      const id = page.url().split("/run/")[1];
      await page.evaluate(() => void Promise.reject({ broken: "on purpose", at: location.href }));
      await page.reload(); // arriving straight at a run is reported differently from walking there
      await page.locator(".gatehead").waitFor();
      await page.evaluate(() => void setTimeout(() => { throw new Error(`broken on purpose at ${location.href}`); }));
      const sent = () => reports.filter((r) => r.includes("broken on purpose"));
      for (let i = 0; i < 100 && !sent().length; i++) await page.waitForTimeout(100);
      const before = reports.length;
      await page.goto("about:blank"); // leaving sends the timings that are still waiting
      for (let i = 0; i < 50 && reports.length === before; i++) await page.waitForTimeout(100);
      assert.ok(reports.length > before, "leaving sent the last timings");
      assert.ok(reports.some((r) => r.includes('"name":"/run/:id"')), "the page is named by its kind");
      assert.equal(sent().length, 1);
      assert.match(sent()[0], /"transaction":"\/run\/:id"/);
      assert.match(sent()[0], /"release":"[0-9a-f]{7,}"/);
      assert.match(sent()[0], /"infer_ip":"never"/);
      // The envelope also says which page was open. Both crashes were on the run, the first after walking there from home.
      const crashes = reports.filter((r) => r.includes("on purpose")).map((r) => JSON.parse(r.split("\n")[0]).trace.transaction);
      assert.deepEqual(crashes, ["/run/:id", "/run/:id"]);
      assert.ok(!reports.some((r) => r.includes("someones-race")), "no report says which page linked here");
      const naming = reports.filter((r) => r.includes(id));
      assert.ok(id.length > 10 && !naming.length, `a report names the run: ${naming[0]?.match(new RegExp(`.{120}${id}.{40}`))}`);
    },
    async "keyboard only"() {
      const page = await open();
      await page.goto(`${base}/s/flexhaus`);
      await page.getByRole("button", { name: "Start cancelling" }).press("Enter");
      await page.locator(".hold").focus();
      await page.keyboard.down(" ");
      await page.getByText("Step 2 of").waitFor({ timeout: 9000 });
      await page.keyboard.up(" ");
    },
  };
  for (const name of Object.keys(flows)) if (!name.includes(process.env.ONLY ?? "")) delete flows[name];
  const results = await Promise.allSettled(Object.values(flows).map((run) => run()));
  results.forEach((r, i) => {
    console.log(r.status === "fulfilled" ? "ok  " : "FAIL", Object.keys(flows)[i]);
    if (r.status === "rejected") { failed = true; console.log("    ", r.reason?.stack ?? r.reason); }
  });
  if (problems.length) { failed = true; console.log("Browser errors:", problems); }
} finally {
  await browser.close();
  kids.forEach((k) => k.kill());
}
process.exit(failed ? 1 : 0);
