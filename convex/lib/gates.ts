import { QUESTIONS } from "./greg";
import { HOOPS, type Hoop, type HoopKind } from "./policy";
import { rng } from "./rng";

export type GateKind =
  | "maze" | "hold" | "call" | "letter" | "window" | "reason" | "offer" | "negative" | "shame" | "confirm" | "exit";

export type Option = { id: string; label: string; loud: boolean };
/** `slip` slides an offer over the form. Pressing its button is a wrong answer. */
export type Trick = "slip";

/** What the server keeps. `answer` never leaves it. */
export type Gate = {
  kind: GateKind;
  title: string;
  body: string;
  quote?: string;
  hoop?: string;
  options?: Option[];
  phrase?: string;
  holdMs?: number;
  trick?: Trick;
  answer: string;
};
export type PublicGate = Omit<Gate, "answer">;

export const toPublic = ({ answer: _answer, ...rest }: Gate): PublicGate => rest;

export type Spec = { kind: GateKind; quote?: string; hoop?: string };

export const RUN_MS = 60_000;
export const HOLD_MS = 4_000;
const MIN_GATES = 6;
const MAX_GATES = 8;
/** Padding for short policies of the made-up companies, in the order it is used. */
const HOUSE: GateKind[] = ["shame", "maze", "reason", "offer", "negative"];
/** The order any real cancellation flow puts these in. */
const ORDER: GateKind[] = ["maze", "hold", "call", "letter", "window", "reason", "offer", "negative", "shame", "confirm", "exit"];

/**
 * Turns hoops into a running order. A made-up company gets padded out. A real
 * one gets only what its page says: no hoops, no game, and they let you go.
 */
export function planGates(hoops: Hoop[], real: boolean): Spec[] {
  const byKind = new Map<GateKind, Spec>();
  const add = (kind: GateKind, spec: Omit<Spec, "kind"> = {}) => byKind.has(kind) || byKind.set(kind, { kind, ...spec });
  for (const { kind, quote } of hoops) {
    const { gate, label } = HOOPS[kind];
    add(gate, { quote, hoop: label });
    // Get through the queue and there's a person at the end of it.
    if (kind === "phone") add("call", { quote, hoop: label });
  }
  if (!real) {
    for (const kind of HOUSE) if (byKind.size < MIN_GATES) add(kind);
  }
  // One closing button of ours, unless their page already ends with a confirmation.
  if (real && !byKind.has("confirm")) add("exit");
  const ordered = ORDER.flatMap((k) => byKind.get(k) ?? []);
  for (const spare of ["negative", "window", "reason"] as const) {
    if (ordered.length <= MAX_GATES) break;
    const at = ordered.findIndex((s) => s.kind === spare);
    if (at >= 0) ordered.splice(at, 1);
  }
  return ordered;
}

type Draft = { label: string; loud?: boolean; right?: boolean };

/** `real` keeps the jokes that would put words in a real company's mouth out of its level. */
export function buildGate(spec: Spec, name: string, seed: number, real: boolean): Gate {
  const r = rng(seed);
  const choose = (drafts: Draft[], keepOrder = false) => {
    const list = keepOrder ? drafts : r.shuffle(drafts);
    const options = list.map((d, i) => ({ id: `o${i}`, label: d.label, loud: !!d.loud }));
    return { options, answer: `o${list.findIndex((d) => d.right)}` };
  };
  /** One time in three the way out is the big button, so size alone tells you nothing. */
  const dress = (right: string, wrong: string[]) => {
    const honest = r.int(3) === 0;
    const loud = honest ? [right] : r.shuffle(wrong).slice(0, 2);
    return choose([right, ...wrong].map((label) => ({ label, right: label === right, loud: loud.includes(label) })));
  };
  const base = { kind: spec.kind, quote: spec.quote, hoop: spec.hoop };
  /** Several hoops share a mechanic. The words follow the hoop that is quoted. */
  const about = (kind: HoopKind) => spec.hoop === HOOPS[kind].label;

  switch (spec.kind) {
    case "maze": {
      const right = r.pick(["End membership", "Leave " + name, "Stop my plan", "Close my account"]);
      return {
        ...base,
        title: about("otherStore") ? "You'll need the other website" : "Manage your membership",
        body: about("otherStore") ? "They can end this. It's on here somewhere." : "Everything you need is right here.",
        ...choose([
          { label: right, right: true },
          ...r.shuffle([
            "Upgrade membership", "Extend membership", "Gift a membership", "Membership perks",
            "Renew early", "Refer a friend", "Update card", "Membership story", "Start a second plan",
            "Stop paper mail", "Leave a review", "End-of-year perks", "Close this tip", "Stop pop-ups",
          ]).slice(0, 9).map((label) => ({ label })),
        ]),
      };
    }
    case "reason": {
      const right = r.pick([
        "None of these. Continue cancelling", "Prefer not to say. Continue cancelling", "Skip this and cancel",
      ]);
      return {
        ...base,
        title: "Before you go, why?",
        body: "Your answer helps us change your mind.",
        ...choose([
          { label: right, right: true },
          ...r.shuffle([
            "Too expensive. Show me a deal", "I'm too busy. Pause me for a month",
            "I forgot I had it. Remind me monthly", "I'm moving. Transfer my plan",
            "I love it too much. Keep it", "Not sure. Let me think about it", "Skip this and go back",
          ]).slice(0, 5).map((label) => ({ label })),
        ]),
      };
    }
    case "offer": {
      if (about("fee")) {
        return {
          ...base,
          title: "Leaving early costs extra",
          body: "Stay, and we'll forget we mentioned it.",
          ...dress(r.pick(["Keep cancelling", "Leave anyway"]), [
            "Stay and skip the fee", "Ask me again next month", "Keep my plan", "Stop cancelling",
          ]),
        };
      }
      const n = r.pick([2, 3, 6]);
      return {
        ...base,
        title: `Wait. ${n} months, half price`,
        body: `Then $49.99 a month until the sun goes out.`,
        ...dress(r.pick(["Decline offer and keep cancelling", "No deal. Cancel me", "Cancel at full price"]), [
          `Claim ${n} months`, "Remind me at checkout", "Decline to leave", "Cancel the cancellation",
        ]),
      };
    }
    case "negative": {
      const [question, yes] = r.pick([
        ["Do you not want to stop not being a member?", false],
        ["Uncheck the box if you'd rather not remain cancelled. Should we leave it checked?", true],
        ["Are you sure you don't want to undo leaving?", true],
        ["Would you like to cancel your cancellation?", false],
        ["Should we ignore your request to leave?", false],
      ] as const);
      // Spelled out so the joke stays winnable when you read it twice.
      return {
        ...base,
        title: question,
        body: about("noRefund")
          ? "Choose carefully. We keep the money either way."
          : "Choose carefully. This form can't be read back to you.",
        ...dress(yes ? "Yes. I am leaving" : "No. I am leaving", [
          yes ? "No. I am leaving my plan on" : "Yes. I am leaving it to you",
          yes ? "Yes, keep me" : "No, keep me",
          "I'm not sure any more",
        ]),
      };
    }
    case "shame": {
      const [guilt, stay] = r.pick([
        ["Your locker will miss you", "Stay and be missed by no one"],
        ["Greg made you a card", "Stay, for Greg"],
        ["Quitters are welcome back any time", "I'm not a quitter"],
        ["We already told your mum you'd stayed", "Don't make it awkward"],
      ] as const);
      return {
        ...base,
        title: guilt,
        body: "Last step. Probably.",
        ...dress(r.pick([`Yes, cancel ${name}`, "Cancel, and I feel fine"]), [stay, "Finish later", "Cancel and stay"]),
      };
    }
    case "hold":
      return {
        ...base,
        title: about("inPerson") ? "Take a number" : "Your call is important to us",
        body: about("inPerson")
          ? "Press and hold to keep your place at the front desk. Let go and you're at the back."
          : "Press and hold to stay on the line. Let go and you lose your place.",
        holdMs: HOLD_MS,
        answer: "held",
      };
    case "call":
      return { ...base, title: r.pick(QUESTIONS), body: "Greg from Retention", answer: "said" };
    case "letter": {
      const phrase = r.pick([
        "I wish to leave", "Please let me go", "I am quite sure", "This is goodbye", "It is not you, Greg",
      ]);
      return {
        ...base,
        title: "Put it in writing",
        body: "Copy this line exactly. Capitals count.",
        phrase,
        answer: phrase,
      };
    }
    case "window": {
      const start = 3 + r.int(6);
      const open = r.int(9);
      const right = r.pick(["Open", "Available", "Free"]);
      return {
        ...base,
        title: about("minimumTerm") ? "Find the day your term ends" : "Pick your cancellation day",
        body: about("minimumTerm") ? "A day early doesn't count. Nor does a day late." : "We process requests on one day a month.",
        ...choose(
          Array.from({ length: 9 }, (_, i) => ({
            label: `${start + i} ${i === open ? right : r.pick(["Closed", "Full", "Holiday", "Opens soon", "Not free"])}`,
            right: i === open,
          })),
          true,
        ),
      };
    }
    case "confirm":
      if (real) {
        return {
          ...base,
          title: "One more button",
          body: "They ask you to confirm. So do we.",
          ...choose([{ label: "Confirm", loud: true, right: true }, { label: "Go back" }]),
        };
      }
      return {
        ...base,
        title: `You left ${name}`,
        body: "All done! We're sorry to see you go.",
        ...choose(
          [
            { label: "Done", loud: true },
            { label: "Tell a friend I'm free", loud: true },
            { label: "*Not final until you confirm. Confirm", right: true },
          ],
          true,
        ),
      };
    case "exit":
      return {
        ...base,
        title: `Cancel ${name}?`,
        body: "The last button.",
        ...choose([{ label: "Cancel", loud: true, right: true }]),
      };
  }
}

const TRICKABLE: GateKind[] = ["reason", "offer", "negative", "shame"];

/** A made-up company slides one slip over one step, never the first two. */
export function buildGates(specs: Spec[], name: string, seed: number, real: boolean): Gate[] {
  const gates = specs.map((spec, i) => buildGate(spec, name, seed + i * 7919, real));
  const open = gates.filter((gate, i) => i >= 2 && TRICKABLE.includes(gate.kind));
  if (!real && open.length > 0) rng(seed ^ 0x5bd1e995).pick(open).trick = "slip";
  return gates;
}

export function accepts(gate: Gate, answer: string): boolean {
  return gate.kind === "letter" ? answer.trim() === gate.answer : answer === gate.answer;
}
