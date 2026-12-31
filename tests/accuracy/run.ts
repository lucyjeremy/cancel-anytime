/**
 * Scores the rules against expected.json.
 *   node tests/accuracy/run.ts FOLDER   where FOLDER holds PAGE.txt files
 * The pages belong to their companies, so only their addresses and hashes are
 * in this repository. Fetch the text with `npx convex run levels:textOf`.
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { HOOPS, readPolicy, RULES, RULES_VERSION, type HoopKind } from "../../convex/lib/policy.ts";

type Page = { page: string; url: string; sha256: string; expected: { kind: HoopKind; quote: string }[] };
const folder = process.argv[2];
const set: string = process.argv[3] ?? "expected";
const { pages } = JSON.parse(readFileSync(new URL(`./${set}.json`, import.meta.url), "utf8")) as { pages: Page[] };

/** The obvious alternative: does the page contain the words at all? */
const keywords = (text: string) => RULES.filter((rule) => rule.match.test(text.replace(/[‘’]/g, "'"))).map((rule) => ({ kind: rule.kind, quote: "" }));

function score(read: (text: string) => { kind: HoopKind; quote: string }[]) {
  const total = { right: 0, missed: 0, invented: 0, perfect: 0 };
  const mistakes: { page: string; kind: HoopKind; what: "missed" | "invented"; quote: string }[] = [];
  for (const { page, sha256, expected } of pages) {
    const text = readFileSync(`${folder}/${page}.txt`, "utf8");
    if (createHash("sha256").update(text).digest("hex") !== sha256) throw new Error(`${page} has changed since it was labelled`);
    const got = read(text);
    const missed = expected.filter((e) => !got.some((g) => g.kind === e.kind));
    const invented = got.filter((g) => !expected.some((e) => e.kind === g.kind));
    total.right += expected.length - missed.length;
    total.missed += missed.length;
    total.invented += invented.length;
    if (!missed.length && !invented.length) total.perfect++;
    mistakes.push(...missed.map((m) => ({ page, kind: m.kind, what: "missed" as const, quote: m.quote })));
    mistakes.push(...invented.map((m) => ({ page, kind: m.kind, what: "invented" as const, quote: m.quote })));
  }
  const cells = pages.length * Object.keys(HOOPS).length;
  return { ...total, cells, correctCells: cells - total.missed - total.invented, mistakes };
}

const rules = score((text) => readPolicy(text).hoops);
const { mistakes: _all, ...plain } = score(keywords);
const result = { rulesVersion: RULES_VERSION, pages: pages.length, rules, keywordSearch: plain };
writeFileSync(new URL(`./${set}.result-v${RULES_VERSION}.json`, import.meta.url), JSON.stringify(result, null, 2) + "\n");
const { mistakes, ...summary } = rules;
console.log("rules ", summary);
console.log("words ", plain);
for (const m of mistakes) console.log(`${m.what.padEnd(8)} ${m.page.padEnd(14)} ${m.kind.padEnd(12)} ${m.quote.slice(0, 150)}`);
