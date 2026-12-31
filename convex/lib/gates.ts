import { HOOPS, type Hoop, type HoopKind } from "./policy";
import { rng } from "./rng";

export type GateKind =
  | "maze" | "reason" | "offer" | "hold" | "letter" | "window" | "negative" | "shame";

export type Option = { id: string; label: string; loud: boolean };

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
  answer: string;
};
export type PublicGate = Omit<Gate, "answer">;

export const toPublic = ({ answer: _answer, ...rest }: Gate): PublicGate => rest;

export type Spec = { kind: GateKind; quote?: string; hoop?: string };

export const RUN_MS = 60_000;
export const HOLD_MS = 4_000;
const MAX_GATES = 7;
const MIN_GATES = 5;
/** Padding for short policies, in the order it is used. */
const HOUSE: GateKind[] = ["maze", "reason", "offer", "negative"];
/** The order any real cancellation flow puts these in. */
const ORDER: GateKind[] = ["maze", "hold", "letter", "window", "reason", "offer", "negative", "shame"];

/** Turns hoops into a running order: one gate per kind, always ending on a guilt trip. */
export function planGates(hoops: Hoop[]): Spec[] {
  const byKind = new Map<GateKind, Spec>();
  for (const hoop of hoops) {
    const { gate, label } = HOOPS[hoop.kind];
    if (!byKind.has(gate)) byKind.set(gate, { kind: gate, quote: hoop.quote, hoop: label });
  }
  if (!byKind.has("shame")) byKind.set("shame", { kind: "shame" });
  for (const kind of HOUSE) {
    if (byKind.size >= MIN_GATES) break;
    if (!byKind.has(kind)) byKind.set(kind, { kind });
  }
  const ordered = ORDER.flatMap((k) => byKind.get(k) ?? []);
  while (ordered.length > MAX_GATES) {
    const spare = ordered.findIndex((s) => !s.quote && s.kind !== "shame");
    ordered.splice(spare >= 0 ? spare : ordered.findIndex((s) => s.kind === "negative"), 1);
  }
  return ordered;
}

type Draft = { label: string; loud?: boolean; right?: boolean };

export function buildGate(spec: Spec, name: string, seed: number): Gate {
  const r = rng(seed);
  const choose = (drafts: Draft[], keepOrder = false) => {
    const list = keepOrder ? drafts : r.shuffle(drafts);
    const options = list.map((d, i) => ({ id: `o${i}`, label: d.label, loud: !!d.loud }));
    return { options, answer: `o${list.findIndex((d) => d.right)}` };
  };
  const base = { kind: spec.kind, quote: spec.quote, hoop: spec.hoop };
  /** Several hoops share a mechanic. The words follow the hoop that is quoted. */
  const about = (kind: HoopKind) => spec.hoop === HOOPS[kind].label;

  switch (spec.kind) {
    case "maze": {
      const right = r.pick(["End membership", "Leave " + name, "Stop my plan"]);
      return {
        ...base,
        title: about("otherStore") ? "You'll need the other website" : "Manage your membership",
        body: about("otherStore") ? "They can end this. It's on here somewhere." : "Everything you need is right here.",
        ...choose([
          { label: right, right: true },
          ...r.shuffle([
            "Upgrade membership", "Extend membership", "Gift a membership", "Membership perks",
            "Renew early", "Refer a friend", "Update card", "Membership story", "Start a second plan",
            "Stop paper mail", "Leave a review", "End-of-year perks",
          ]).slice(0, 8).map((label) => ({ label })),
        ]),
      };
    }
    case "reason": {
      const right = r.pick(["None of these. Continue cancelling", "Prefer not to say. Continue cancelling"]);
      return {
        ...base,
        title: "Before you go, why?",
        body: "Your answer helps us change your mind.",
        ...choose([
          { label: right, right: true },
          ...r.shuffle([
            "Too expensive. Show me a deal", "I'm too busy. Pause me for a month",
            "I forgot I had it. Remind me monthly", "I'm moving. Transfer my plan",
            "I love it too much. Keep it", "Not sure. Let me think about it",
          ]).slice(0, 4).map((label) => ({ label })),
        ]),
      };
    }
    case "offer": {
      if (about("fee")) {
        return {
          ...base,
          title: "Leaving early costs extra",
          body: "Stay, and we'll forget we mentioned it.",
          ...choose([
            { label: "Stay and skip the fee", loud: true },
            { label: "Ask me again next month", loud: true },
            { label: "Keep cancelling", right: true },
            { label: "Keep my plan" },
          ]),
        };
      }
      const n = r.pick([2, 3, 6]);
      return {
        ...base,
        title: `Wait. ${n} months, half price`,
        body: `Then $49.99 a month until the sun goes out.`,
        ...choose([
          { label: `Claim ${n} months`, loud: true },
          { label: "Remind me at checkout", loud: true },
          { label: "Decline offer and keep cancelling", right: true },
          { label: "Decline to leave" },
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
          : "Choose carefully. Our agent has gone to lunch.",
        ...choose([
          { label: yes ? "Yes. I am leaving" : "No. I am leaving", right: true },
          { label: yes ? "No. I am leaving my plan on" : "Yes. I am leaving it to you", loud: true },
          { label: yes ? "Yes, keep me" : "No, keep me", loud: true },
        ]),
      };
    }
    case "shame": {
      const [guilt, stay] = r.pick([
        ["Your locker will miss you", "Stay and be missed by no one"],
        ["Greg in Billing made you a card", "Stay, for Greg"],
        ["Quitters are welcome back any time", "I'm not a quitter"],
      ] as const);
      return {
        ...base,
        title: guilt,
        body: "Last step. Probably.",
        ...choose([
          { label: stay, loud: true },
          { label: "Finish later", loud: true },
          { label: `Yes, cancel ${name}`, right: true },
        ]),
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
    case "letter": {
      const phrase = r.pick(["I wish to leave", "Please let me go", "I am quite sure"]);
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
      return {
        ...base,
        title: about("minimumTerm") ? "Find the day your term ends" : "Pick your cancellation day",
        body: about("minimumTerm") ? "A day early doesn't count. Nor does a day late." : "We process requests on one day a month.",
        ...choose(
          Array.from({ length: 9 }, (_, i) => ({
            label: `${start + i} ${i === open ? "Open" : r.pick(["Closed", "Full", "Holiday", "Opens soon"])}`,
            right: i === open,
          })),
          true,
        ),
      };
    }
  }
}

export function buildGates(specs: Spec[], name: string, seed: number): Gate[] {
  return specs.map((spec, i) => buildGate(spec, name, seed + i * 7919));
}

export function accepts(gate: Gate, answer: string): boolean {
  return gate.kind === "letter" ? answer.trim() === gate.answer : answer === gate.answer;
}
