/**
 * Reads a cancellation policy and lists the hoops it describes.
 *
 * No model is involved. Every hoop is a named rule plus the sentence that
 * triggered it, so anyone can check the reading against the page.
 */
export const HOOPS = {
  phone: { label: "Phone call", gate: "hold" },
  inPerson: { label: "Turn up in person", gate: "hold" },
  mail: { label: "Written letter", gate: "letter" },
  notice: { label: "Notice period", gate: "window" },
  minimumTerm: { label: "Minimum term", gate: "window" },
  chat: { label: "Talk to an agent", gate: "negative" },
  login: { label: "Sign in first", gate: "maze" },
  otherStore: { label: "Cancel somewhere else", gate: "maze" },
  survey: { label: "Give a reason", gate: "reason" },
  offer: { label: "Retention offer", gate: "offer" },
  fee: { label: "Cancellation fee", gate: "offer" },
  noRefund: { label: "No refund", gate: "negative" },
  dataLoss: { label: "You lose your stuff", gate: "shame" },
  confirm: { label: "Extra confirmation", gate: "shame" },
} as const;

export type HoopKind = keyof typeof HOOPS;
export type Hoop = { kind: HoopKind; quote: string };

type Rule = { kind: HoopKind; match: RegExp; unless?: RegExp };

const RULES: Rule[] = [
  {
    kind: "phone",
    match: /\b(call(ing)? (us|our|the|customer|member|support|\+?[\d(])|by (tele)?phone|over the phone|(tele)?phone (us|our|call)|speak (to|with) (a|an|our) (representative|specialist|advisor|adviser))\b|\bcall \+?[\d(]/i,
    unless: /\b(no|without|don'?t|do not|never|not)\b[^.]{0,40}\b(call|phone|speak)/i,
  },
  {
    kind: "inPerson",
    match: /\b(in person|visit (your|the|a) (home |local )?(club|gym|branch|store|location|office)|at (your|the) (home|local) (club|gym|branch)|front desk)\b/i,
    unless: /\b(no|without|don'?t|do not|never|not)\b[^.]{0,40}\b(visit|in person)/i,
  },
  {
    kind: "mail",
    match: /\b(certified (mail|letter)|registered (mail|post)|by (post|mail)\b|written (notice|request|letter|cancellation)|in writing|(send|mail|post) (us )?a (signed )?letter)/i,
    unless: /\b(no|without|don'?t|do not|never|not)\b[^.]{0,40}\b(letter|writing|written|mail|post)\b/i,
  },
  {
    kind: "notice",
    match: /\b(\d+|one|two|three|seven|ten|fourteen|thirty|sixty|ninety)[ -]?(calendar |business |full )?(hours?|days?|weeks?|months?)['’]?s?\b[^.]{0,40}\b(notice|before|prior|in advance|ahead)\b|\bnotice period\b/i,
    unless: /\b(no|without( any)?) (notice|notice period)\b/i,
  },
  {
    kind: "minimumTerm",
    match: /\b(minimum (term|commitment|period|membership)|(annual|yearly|\d+[ -]month) (commitment|contract)|commitment period|end of (your|the) (contract|commitment|minimum term))\b/i,
    unless: /\b(no|without( a| any)?) (minimum|commitment|contract|annual)/i,
  },
  {
    kind: "chat",
    match: /\b((live )?chat (with|to) (us|our|a|an)|contact (our |the )?(customer (service|support|care)|support( team)?|member services)|contact us|open a (support )?ticket)\b[^.]*/i,
    unless: /\b(no|without|don'?t|do not|never)\b[^.]{0,40}\b(contact|chat|ticket)|\b(questions?|trouble|help|problems?)\b/i,
  },
  {
    kind: "login",
    match: /\b(log|sign)(ged|ging|ing)?[ -]?in(to)?\b/i,
    unless: /\b(no|without|don'?t|do not)\b[^.]{0,30}\b(log|sign)/i,
  },
  {
    kind: "otherStore",
    match: /\b(through|via|with|from|using) (the )?(apple|google play|app store|itunes|amazon|roku|paypal|third[- ]party|your (mobile )?(provider|carrier))\b/i,
  },
  {
    kind: "survey",
    match: /\b((select|choose|pick|give|tell us|provide|enter|state)\b[^.]{0,30}\b(reason|why)|why (you|you'?re|you are) (leaving|cancell?ing)|(exit |short |brief )survey)\b/i,
    unless: /\b(no|without( a)?|don'?t need|not required|optional)\b[^.]{0,30}\b(reason|survey|why)/i,
  },
  {
    kind: "offer",
    match: /\b((special|discounted|exclusive|retention|better) (offer|rate|price|deal)s?|(pause|freeze|downgrade)\b[^.]{0,40}\b(instead|membership|subscription|plan|account)|before you go|instead of cancell?ing)\b/i,
  },
  {
    kind: "fee",
    match: /\b((early )?(cancell?ation|termination|exit|admin(istration)?|processing) (fee|charge)s?|(fee|charge) (of|for) [^.]{0,20}(cancel|terminat)|remaining balance)/i,
    unless: /\b(no|without( an?| any)?|never|free of|zero|not charge[^.]{0,20})\b[^.]{0,25}\b(fee|charge)/i,
  },
  {
    kind: "noRefund",
    match: /\b(non[- ]?refundable|no (partial |pro[- ]?rated )?refunds?|(not|won'?t|cannot|can'?t|do not|don'?t)\b[^.]{0,25}\brefund(s|ed|able)?)\b/i,
  },
  {
    kind: "dataLoss",
    match: /\b((lose|losing|forfeit|loss of)\b[^.]{0,30}\b(access|data|files?|history|credits?|points?|rewards?|content|benefits?)|(permanently |be )(deleted|erased|removed)|(credits?|points?|rewards?)\b[^.]{0,20}\bexpire)\b/i,
    unless: /\b(not|won'?t|never)\b[^.]{0,10}\b(lose|be deleted|forfeit)/i,
  },
  {
    kind: "confirm",
    match: /\b(confirm(ation)? (your |the )?(cancell?ation|request|by email|email|link)|confirmation (email|link|code)|click [^.]{0,30}\bagain\b|(continue|confirm) to cancel|finish cancell?ation)\b/i,
    unless: /\b(receive|get|send you|we(?:'ll| will) (email|send))\b/i,
  },
];

const CANCEL = /\b(cancel(s|led|ed|ling|ing|lation|ation)?|terminat(e|es|ing|ion)|unsubscribe|end (your|the|my) (membership|subscription|plan|contract)|quit)\b/i;

/** Strips markdown and splits into sentences short enough to quote. */
export function sentences(text: string): string[] {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/[*_`]+/g, "")
    .replace(/[#>|]+/g, " ")
    .split(/\n+|(?<=[.!?])\s+(?=["“'(A-Z0-9])/)
    .map((s) => s.replace(/^\s*(?:[-+•]|\d+[.)])\s+/, "").replace(/\s+/g, " ").trim())
    .filter((s) => s.length >= 12 && s.length <= 320);
}

export type Reading = { mentionsCancel: boolean; hoops: Hoop[]; read: number };

export function readPolicy(text: string): Reading {
  const lines = sentences(text.slice(0, 120_000));
  const about = lines.map((line) => CANCEL.test(line));
  const hoops: Hoop[] = [];
  for (const rule of RULES) {
    let best = -1;
    for (let i = 0; i < lines.length; i++) {
      if (!rule.match.test(lines[i]) || rule.unless?.test(lines[i])) continue;
      // A sentence that talks about cancelling beats one that only sits next to it.
      if (about[i]) {
        best = i;
        break;
      }
      if (best < 0 && (about[i - 1] || about[i + 1])) best = i;
    }
    if (best >= 0) hoops.push({ kind: rule.kind, quote: lines[best] });
  }
  return { mentionsCancel: about.some(Boolean), hoops, read: lines.length };
}

export function grade(count: number): { name: string; line: string } {
  if (count === 0) return { name: "Open door", line: "We found no hoops in this text." };
  if (count <= 2) return { name: "Revolving door", line: "A step or two, then you're out." };
  if (count <= 4) return { name: "Long corridor", line: "Bring a snack." };
  if (count <= 6) return { name: "Maze", line: "Leave a trail of string." };
  return { name: "Oubliette", line: "They built it for people to be forgotten in." };
}
