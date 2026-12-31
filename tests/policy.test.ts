import { describe, expect, test } from "vitest";
import { readPolicy } from "../convex/lib/policy";
import { samples } from "../convex/lib/samples";
import { accepts, buildGates, planGates } from "../convex/lib/gates";

const kinds = (text: string) => readPolicy(text).hoops.map((h) => h.kind);

describe("reading a policy", () => {
  test.each([
    ["To cancel, call us at 555-0100.", "phone"],
    ["Cancel by visiting the front desk of your club.", "inPerson"],
    ["Cancellation must be sent by certified mail.", "mail"],
    ["You must cancel at least 24 hours before renewal.", "notice"],
    ["Cancelling before the end of your contract is not possible.", "minimumTerm"],
    ["Sign in to your account to cancel.", "login"],
    ["If you subscribed through Apple, cancel there.", "otherStore"],
    ["An early termination fee applies when you cancel.", "fee"],
    ["If you cancel, payments are non-refundable.", "noRefund"],
    ["When you cancel you will lose access to your files.", "dataLoss"],
  ])("%s", (text, kind) => expect(kinds(text)).toContain(kind));

  test.each([
    "Cancel online any time. There is no cancellation fee.",
    "Cancel in one click. You don't need to call us.",
    "Cancel whenever you like, without a minimum term.",
    "Cancel with no notice period.",
  ])("does not invent a hoop: %s", (text) => expect(kinds(text)).toEqual([]));

  test("ignores hoops that have nothing to do with cancelling", () => {
    expect(kinds("Call us to book a class.\nOur pool is open daily.\nTowels are free.\nYou can cancel online.")).toEqual([]);
  });

  test("quotes are verbatim, minus markdown", () => {
    const [hoop] = readPolicy("- To **cancel**, [call us](https://x.test) on a weekday.").hoops;
    expect(hoop.quote).toBe("To cancel, call us on a weekday.");
  });

  test("a page that never mentions cancelling is refused", () => {
    expect(readPolicy("Welcome to our shop. Call us today.").mentionsCancel).toBe(false);
  });

  test("survives a hostile wall of text quickly", () => {
    const start = Date.now();
    readPolicy("cancel 30 days ".repeat(20_000) + "\n" + "no ".repeat(40_000));
    expect(Date.now() - start).toBeLessThan(1500);
  });
});

describe("gates", () => {
  test("each gate has exactly one reachable answer, for many seeds", () => {
    for (const level of samples) {
      for (let seed = 0; seed < 300; seed++) {
        for (const gate of buildGates(planGates(level.hoops), level.name, seed)) {
          if (!gate.options) continue;
          expect(gate.options.filter((o) => accepts(gate, o.id))).toHaveLength(1);
          expect(new Set(gate.options.map((o) => o.label)).size).toBe(gate.options.length);
        }
      }
    }
  });
  test("samples and an empty policy both make 5 to 7 gates ending in guilt", () => {
    for (const hoops of [...samples.map((s) => s.hoops), []]) {
      const plan = planGates(hoops);
      expect(plan.length).toBeGreaterThanOrEqual(5);
      expect(plan.length).toBeLessThanOrEqual(7);
      expect(plan.at(-1)!.kind).toBe("shame");
    }
  });
});
