/** Speaks and hears every line in phrases.json on the deployment, and keeps the result. */
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";

const { lines } = JSON.parse(readFileSync(new URL("./phrases.json", import.meta.url), "utf8"));
// Making the speech is limited to 50 lines a minute, so take it in two halves.
const groups = [0, 1].map((g) => lines.map((line, i) => ({ ...line, i })).filter((l) => l.i % 2 === g));
const heard = [];
for (const [g, group] of groups.entries()) {
  if (g > 0) await new Promise((done) => setTimeout(done, 25_000));
  const args = JSON.stringify({ lines: group.map(({ say, voice, noise }) => ({ say, voice, noise })) });
  const { stdout } = await promisify(execFile)("npx", ["convex", "run", "voice:rehearse", args], { maxBuffer: 1e7 });
  JSON.parse(stdout).forEach((result, n) => (heard[group[n].i] = { ...group[n], ...result }));
}
const wrong = heard.filter((h) => h.verdict !== h.expect);
const summary = {
  lines: heard.length, right: heard.length - wrong.length,
  yesLines: heard.filter((h) => h.expect === "yes").length, yesCaught: heard.filter((h) => h.expect === "yes" && h.verdict === "yes").length,
  trappedUnfairly: heard.filter((h) => h.expect !== "yes" && h.verdict === "yes").length,
};
writeFileSync(new URL("./result.json", import.meta.url), JSON.stringify({ measured: new Date().toISOString(), summary, wrong: wrong.map(({ say, expect, verdict, heard, noise }) => ({ say, expect, verdict, heard, noise })), all: heard.map(({ i: _i, ms: _ms, ...h }) => h) }, null, 1) + "\n");
console.log(summary);
for (const h of wrong) console.log(`expected ${h.expect}, got ${h.verdict}: said "${h.say}" heard "${h.heard}"${h.noise ? " (hiss)" : ""}`);
