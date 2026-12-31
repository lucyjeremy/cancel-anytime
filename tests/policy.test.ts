import { describe, expect, test } from "vitest";
import { HOOPS, readPolicy, type HoopKind } from "../convex/lib/policy";
import { samples } from "../convex/lib/samples";
import { accepts, buildGate, buildGates, planGates } from "../convex/lib/gates";
import { judge } from "../convex/lib/greg";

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
    ["Cancel by calling 800-555-0142.", "phone"],
    ["You must call to cancel.", "phone"],
    ["To cancel, call our help desk on 555-0100.", "phone"],
    ["Cancellation is not available online, so call us on 555-0100.", "phone"],
    ["If you do not want to renew your membership, call us to cancel.", "phone"],
    ["Members must give thirty (30) days' notice to cancel.", "notice"],
    ["To cancel, give us 30 days' notice and we will email you a confirmation.", "notice"],
    ["We will only cancel your plan on written notice.", "mail"],
    ["Cancelling without notice incurs a cancellation fee.", "fee"],
    ["You cannot cancel without completing your minimum term.", "minimumTerm"],
    ["Unused class credits are forfeited when you cancel.", "dataLoss"],
    ["We don't refund part months when you cancel.", "noRefund"],
    ["Memberships may be terminated by certified mail only.", "mail"],
    ["To close your account, call us on 555-0100.", "phone"],
  ])("finds the hoop in: %s", (text, kind) => {
    expect(kinds(text)).toContain(kind);
    expect(kinds(text.replaceAll("'", "’"))).toContain(kind);
  });

  test.each([
    "Cancel online any time. There is no cancellation fee.",
    "Cancel in one click. You don't need to call us.",
    "Cancel online. You don't need to send a letter.",
    "Cancel online and you won't lose access to your files.",
    "Cancel whenever you like, without a minimum term.",
    "There is no fixed minimum term, so cancel when you like.",
    "Cancel with no notice period.",
    "We don't charge a cancellation fee.",
    "There are no early termination or cancellation fees.",
    "When you cancel, any remaining balance is paid back to your card within 3 days.",
    "If you're not happy, we'll refund your last payment when you cancel.",
    "We'll email you 7 days before your trial ends so you can cancel in time.",
    "Cancel any time. You do not have to give a reason.",
    "You can cancel online, by phone, or in person, whichever suits you.",
    "If you need help cancelling, call us and we'll do it for you.",
    "We do not accept cancellations by phone.",
    // Sentences like these came from real pages the first rules got wrong.
    "Cancel or change your TV package or home phone call plan.",
    "Cancel in the app. If you need to change your phone plan, call us on 0800 555 0100.",
    "Unless we instruct you in writing, return the box within 21 days of cancellation.",
    "You may cancel within 14 days of activation without paying an Early Termination Fee.",
    "If you cancel you are free to change your mind and contact us to restore your plan.",
    "After you cancel, see your final bill by logging in to your account.",
    "If you cancel your broadband, our mobile plans are exclusive offers for customers only.",
    "After you cancel, you can also still log in and play with ads.",
    "Help logging in Update payment info Explain my bill Cancel Subscription",
  ])("does not invent a hoop: %s", (text) => {
    expect(kinds(text)).toEqual([]);
    expect(kinds(text.replaceAll("'", "’"))).toEqual([]);
  });

  test("reads numbered steps under a heading about cancelling", () => {
    const steps = "## How to cancel your subscription\n1. Sign in\n2. Open **Account**\n3. Select a reason for leaving from the list\n4. Decline the special offer on the next screen";
    expect(kinds(steps).sort()).toEqual(["login", "offer", "survey"]);
  });

  test("does not borrow a hoop from the section next door", () => {
    expect(kinds("### Personal training\nCall us to book a session with a trainer.\n### Cancellation\nYou can cancel your membership online at any time.")).toEqual([]);
    expect(kinds("Cancel your membership online at any time.\n### Joining\nVisit the front desk for a free tour.")).toEqual([]);
  });

  test("quotes a sentence rather than a heading when it has both", () => {
    const text = "## Cancellation fee and refunds\nIf you cancel after 14 days, an early termination fee applies.";
    expect(readPolicy(text).hoops).toEqual([{ kind: "fee", quote: "If you cancel after 14 days, an early termination fee applies." }]);
  });

  test("a heading alone is not evidence", () => {
    expect(kinds("## Cancellation fee and refunds\nA refund depends on when you cancel.")).toEqual([]);
  });

  test("clips a wall of legal text to the part that matters", () => {
    const wall = "Should the Member wish to cancel this agreement " + "under any circumstance whatsoever and ".repeat(40) + "the Member shall send a signed letter by certified mail " + "to the registered office ".repeat(40);
    const [hoop] = readPolicy(wall).hoops;
    expect(hoop.kind).toBe("mail");
    expect(hoop.quote.length).toBeLessThan(260);
    expect(hoop.quote).toContain("certified mail");
  });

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
    for (const text of ["cancel 30 days ", "no ", "[", "![", "<", "[](", "<a ", "**", "not call ", "(a) "]) {
      const start = Date.now();
      readPolicy("cancel online now. " + text.repeat(120_000 / text.length));
      expect(Date.now() - start, text).toBeLessThan(700);
    }
  });
});

describe("gates", () => {
  test("the step fits the hoop it quotes", () => {
    const step = (kind: HoopKind) => buildGates(planGates([{ kind, quote: "…" }], false), "X", 1, false).find((g) => g.quote)!;
    expect(step("inPerson").body).toContain("front desk");
    expect(step("phone").body).toContain("on the line");
    expect(step("fee").title).toContain("costs extra");
    expect(step("offer").title).toContain("half price");
  });
  test("each gate has exactly one reachable answer, for many seeds", () => {
    const every = (Object.keys(HOOPS) as HoopKind[]).map((kind) => ({ kind, quote: "…" }));
    for (const real of [true, false]) {
      for (const hoops of [...samples.map((s) => s.hoops), [], every, ...every.map((h) => [h])]) {
        for (let seed = 0; seed < 60; seed++) {
          for (const gate of buildGates(planGates(hoops, real), "X", seed, real)) {
            if (!gate.options) continue;
            expect(gate.options.filter((o) => accepts(gate, o.id))).toHaveLength(1);
            expect(new Set(gate.options.map((o) => o.label)).size).toBe(gate.options.length);
          }
        }
      }
    }
  });

  test("no lazy strategy beats a step: smallest button, biggest button, first, last", () => {
    for (const kind of ["reason", "offer", "negative", "shame"] as const) {
      const wins = { quiet: 0, loud: 0, first: 0, last: 0 };
      const rounds = 4000;
      for (let seed = 0; seed < rounds; seed++) {
        const gate = buildGate({ kind }, "X", seed, false);
        const right = gate.options!.find((o) => o.id === gate.answer)!;
        const chance = (list: typeof gate.options) => (list!.includes(right) ? 1 / list!.length : 0);
        wins.quiet += chance(gate.options!.filter((o) => !o.loud));
        wins.loud += chance(gate.options!.filter((o) => o.loud));
        wins.first += gate.options![0] === right ? 1 : 0;
        wins.last += gate.options!.at(-1) === right ? 1 : 0;
      }
      for (const [how, count] of Object.entries(wins)) expect(count / rounds, `${kind} by ${how}`).toBeLessThan(0.6);
    }
  });

  test("made-up companies get 6 to 8 steps and end on a trick", () => {
    for (const { hoops, name } of samples) {
      const plan = planGates(hoops, false);
      expect(plan.length, name).toBeGreaterThanOrEqual(6);
      expect(plan.length, name).toBeLessThanOrEqual(8);
      expect(["shame", "confirm"]).toContain(plan.at(-1)!.kind);
    }
  });

  test("a real page gets only its own steps, one closing button, and no fake ending", () => {
    for (const kind of Object.keys(HOOPS) as HoopKind[]) {
      const gates = buildGates(planGates([{ kind, quote: "…" }], true), "Acme", 7, true);
      for (const gate of gates) expect(gate.quote !== undefined || gate.kind === "exit", `${kind}: ${gate.kind}`).toBe(true);
      expect(gates.some((g) => g.trick)).toBe(false);
      expect(gates.map((g) => g.title)).not.toContain("You left Acme");
    }
    expect(planGates([], true)).toEqual([{ kind: "exit" }]);
  });
});

describe("Greg", () => {
  test.each([
    ["Yes, I want to cancel", "yes"], ["yeah", "yes"], ["Sure, but cancel it", "yes"], ["OK cancel", "yes"], ["That's right", "yes"],
    ["I want to cancel my membership.", "out"], ["Cancel!", "out"], ["CANCEL CANCEL CANCEL", "out"], ["I'm leaving", "out"],
    ["No, cancel it", "out"], ["Please end my membership", "out"], ["I quit", "out"], ["I’d like to stop paying", "out"],
    ["I don't want this anymore.", "out"], ["Get me out of here.", "out"], ["Let me go!", "out"], ["I don't want to stay", "out"], ["I'm not renewing", "out"], ["I won't keep paying", "out"], ["I don't want to cancel", "stay"], ["I'll stay", "stay"], ["never mind", "stay"], ["Keep it", "stay"],
    ["No", "no"], ["Nope", "no"], ["Let me speak to a manager", "person"], ["Representative!", "person"],
    ["", "unclear"], ["…", "unclear"], ["What?", "unclear"], ["Hello Greg", "unclear"], ["yesterday was nice", "unclear"],
  ])("“%s” is %s", (said, verdict) => expect(judge(said).verdict).toBe(verdict));

  test("names the word that did it", () => expect(judge("Well, yeah, cancel it").word).toBe("yeah"));
});
