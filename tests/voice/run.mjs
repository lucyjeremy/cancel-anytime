/** Speaks and hears every line in phrases.json on the deployment, and keeps the result. */
import { execFile } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { promisify } from "node:util";

const { lines } = JSON.parse(readFileSync(new URL("./phrases.json", import.meta.url), "utf8"));
const groups = Array.from({ length: 5 }, (_, g) => lines.map((line, i) => ({ ...line, i })).filter((l) => l.i % 5 === g));
const heard = [];
await Promise.all(groups.map(async (group) => {
  const args = JSON.stringify({ lines: group.map(({ say, voice, noise }) => ({ say, voice, noise })) });
  const { stdout } = await promisify(execFile)("npx", ["convex", "run", "voice:rehearse", args], { maxBuffer: 1e7 });
  JSON.parse(stdout).forEach((result, n) => (heard[group[n].i] = { ...group[n], ...result }));
}));
const times = heard.map((h) => h.ms).sort((a, b) => a - b);
const wrong = heard.filter((h) => h.verdict !== h.expect);
const summary = {
  lines: heard.length, right: heard.length - wrong.length,
  yesLines: heard.filter((h) => h.expect === "yes").length, yesCaught: heard.filter((h) => h.expect === "yes" && h.verdict === "yes").length,
  trappedUnfairly: heard.filter((h) => h.expect !== "yes" && h.verdict === "yes").length,
  waitMs: { typical: times[Math.floor(times.length / 2)], slowest: times.at(-1) },
};
writeFileSync(new URL("./result.json", import.meta.url), JSON.stringify({ measured: new Date().toISOString(), summary, wrong: wrong.map(({ say, expect, verdict, heard, noise }) => ({ say, expect, verdict, heard, noise })), all: heard.map(({ i: _i, ...h }) => h) }, null, 1) + "\n");
console.log(summary);
for (const h of wrong) console.log(`expected ${h.expect}, got ${h.verdict}: said "${h.say}" heard "${h.heard}"${h.noise ? " (hiss)" : ""}`);
