/**
 * Reads a cancellation policy and lists the hoops it describes.
 *
 * No model is involved. Every hoop is a named rule plus the sentence that
 * triggered it, so anyone can check the reading against the page.
 */
export const HOOPS = {
  phone: { label: "Phone call", gate: "hold", group: "way" },
  inPerson: { label: "Turn up in person", gate: "hold", group: "way" },
  mail: { label: "Written letter", gate: "letter", group: "way" },
  notice: { label: "Notice period", gate: "window", group: "way" },
  chat: { label: "Talk to an agent", gate: "call", group: "way" },
  survey: { label: "Give a reason", gate: "reason", group: "way" },
  offer: { label: "Retention offer", gate: "offer", group: "way" },
  minimumTerm: { label: "Minimum term", gate: "window", group: "cost" },
  fee: { label: "Cancellation fee", gate: "offer", group: "cost" },
  noRefund: { label: "No refund", gate: "negative", group: "cost" },
  dataLoss: { label: "You lose your stuff", gate: "shame", group: "cost" },
  login: { label: "Sign in first", gate: "maze", group: "ordinary" },
  otherStore: { label: "Cancel somewhere else", gate: "maze", group: "ordinary" },
  confirm: { label: "Extra confirmation", gate: "confirm", group: "ordinary" },
} as const;

/** What a finding means for the person leaving. Ordinary steps don't count against a company. */
export const GROUPS = { way: "In your way", cost: "Costs you", ordinary: "Ordinary steps" } as const;
export const counted = (hoops: { kind: string }[]) =>
  hoops.filter((h) => HOOPS[h.kind as HoopKind].group !== "ordinary").length;

/** Goes up when the rules change, so pages read by older rules are read again. */
export const RULES_VERSION = 9;

export type HoopKind = keyof typeof HOOPS;
export type Hoop = { kind: HoopKind; quote: string };

/** `itself`: the sentence must mention cancelling. "Contact support" sits on every page. */
type Rule = { kind: HoopKind; match: RegExp; unless?: RegExp; itself?: boolean };

/** A "no" that reaches these words without crossing a comma, colon, "so", "unless" or "until". */
const denied = (words: string) =>
  String.raw`\b(?:no|without|never|not|cannot|\w+n't)\b(?:(?!\b(?:until|unless|so|but|then|must)\b)[^.,;:]){0,40}\b(?:${words})`;
/** "Cancel online, by phone or in person" is a choice, not a hoop. */
const CHOICE = String.raw`\b(?:online|live chat|chat to us)\b[^.]{0,40}\bor (?:call|phone|ring)\b|\bby phone or (?:live )?chat\b|(?:\b(?:can|may) (?:also )?|^)cancel\b[^.]{0,30}\b(?:online|website|app)\b[^.]{0,40}\bor\b`;
/** How you joined, not how you leave. */
const JOINED = String.raw`\b(?:purchas\w+|bought|sign(?:ed)? up|subscribed|take out|took out|started|order(?:ed)?)\b[^.]{0,120}\b(?:phone|mail|post|person|agent)\b`;
const any = (...parts: string[]) => new RegExp(parts.join("|"), "i");

export const RULES: Rule[] = [
  {
    kind: "phone",
    match: /\b((call|ring)(ing)? (us|our|the|customer|member|support|to cancel)|by (tele)?phone|over the (tele)?phone|(tele)?phone (us|our)|(a|one) (tele)?phone call|speak (to|with) (a|an|our) (\w+ )?(representative|specialist|advis[eo]r|agent))\b|\bcall(ing)? \+?[\d(]/i,
    unless: any(denied("call|phone|speak|ring"), CHOICE, JOINED, String.raw`\b(?:need (?:any |some |more )?help|having trouble|further assistance|answer any questions)\b`, String.raw`\bto (?:change|upgrade|add|join|buy|order|book)\b[^.]{0,60}\b(?:call|phone|ring)`),
  },
  {
    kind: "inPerson",
    match: /\b(in person|visit (your|the|a) (home |local )?(club|gym|branch|store|location|office)|at (your|the) (home|local) (club|gym|branch)|front desk)\b/i,
    unless: any(denied("visit|in person"), CHOICE, JOINED),
  },
  {
    kind: "mail",
    match: /\b(certified (mail|letter)|registered (mail|post)|by (post|mail)\b|written (notice|request|letter|cancellation)|in writing|(send|mail|post) (us )?a (signed )?letter)/i,
    unless: any(denied(String.raw`(?:letter|writing|written|mail|post)\b`), JOINED, String.raw`\b(?:should you wish|if you prefer)\b`, String.raw`\bwe(?:'ll| will)? (?:confirm|instruct|notify|tell|reply|respond|acknowledge|write|send)\b[^.]{0,40}\b(?:writing|written|post|mail)\b`),
  },
  {
    kind: "notice",
    match: /\b(\d+|one|two|three|seven|ten|fourteen|thirty|sixty|ninety)( ?\(\w+\))?[ -]?(calendar |business |full )?(hours?|days?|weeks?|months?)['’]?s?\b[^.]{0,40}\b(notice|before|prior|in advance|ahead)\b|\bnotice period\b|\b(give|at least|minimum of)\b[^.]{0,20}\b\d+ (calendar |business |full )?(hours?|days?|weeks?|months?)\b[^.]{0,25}\bcancel/i,
    unless: /\b(no|without( any)?) (notice|notice period)\b(?! (pay|incur|will|are|is))|\bwe('ll| will) (remind|email|notify|tell|text|send|let you know)\b[^.,;]{0,30}\b(\d+|one|two|three|seven|ten|fourteen|thirty)\b/i,
  },
  {
    kind: "minimumTerm",
    match: /\b(minimum (term|commitment|period|membership)|(annual|yearly|\d+[ -]month) (commitment|contract)|commitment period|obligation period|(in|under) (a|your) (\d+[ -]\w+ )?commitment|end of (your|the) (contract|commitment|minimum term))\b/i,
    unless: /\b(no|without)( a| any)?( fixed| set| long[- ]term)? (minimum|commitment|contract|annual)/i,
  },
  {
    kind: "chat",
    itself: true,
    match: /\b((live )?chat (with|to) (us|our|a|an)|contact (our |the )?(customer (service|support|care)|support( team)?|member services)|contact us|(open|submit|raise) an? [^a-z]{0,3}(support )?(ticket|request)|contact\b[^.]{0,60}\bsupport team|(email|contact?|write to)\b[^.]{0,30}\S+@\S+|cancel (by|via) (live )?(chat|email)|contact your [^.]{0,30}\bto cancel)\b[^.]*/i,
    unless: any(denied("contact|chat|ticket"), String.raw`\b(?:in writing|by phone|by post)\b`, String.raw`\b(?:questions?|trouble|help|problems?|change your mind|restore|rejoin|reactivate)\b`),
  },
  {
    kind: "login",
    // Only as a step: "sign in and open…", not "you can still log in".
    match: /(?:^|[,:]\s+|\b(?:must|need to|have to|first|then|please|once|after|when|by|be|you're|you are|and|make sure to|sure you)\s+)(?:log|sign)(?:ged|ging|ed|ing)?[ -]?in(?:to)?\b|\bgoing into your\b[^.]{0,30}\baccount\b/i,
    unless: any(denied("log|sign"), String.raw`\b(?:help|trouble|problems?|see|view|check|download)\b[^.]{0,40}\b(?:log|sign)`),
  },
  {
    kind: "otherStore",
    match: /\b(get in touch with|contact) your (agent|reseller|carrier|provider)\b|\b(through|via|with|from|using) (the |an? )?(apple|google play|app store|itunes|amazon|roku|paypal|third[- ]party|your (mobile )?(provider|carrier))\b/i,
  },
  {
    kind: "survey",
    match: /\b((select|choose|pick|give|tell us|provide|enter|state)\b[^.]{0,30}\b(reason|why)|why (you|you'?re|you are) (leaving|cancell?ing)|cancell?ation reason|(exit |short |brief )survey)\b/i,
    unless: any(denied("reason|survey|why"), String.raw`\bfor any reason\b|\boptional\b`),
  },
  {
    kind: "offer",
    match: /\b((special|discounted|retention|better) (offer|rate|price|deal)s?|(you can|you may|you could|able to|option to|consider|why not|like to|or) (also |always )?(?<!upgrade or )(pause|freeze|downgrad)(ing|e)?\b[^.]{0,40}\b(instead|membership|subscription|plans?|account)|instead of cancell?ing|temporary (hold|pause)|(more affordable|cheaper|flexible) (plan|option|package)s?|(affordable|flexible) or \w+ options|find you a better)\b/i,
  },
  {
    kind: "fee",
    match: /\b((early )?(cancell?ation|termination|disconnection|exit|buy-?out|admin(istration)?|processing) (fee|charge)s?|(fee|charge) (of|for) [^.]{0,20}(cancel|terminat)|remaining balance)/i,
    unless: /\b(no|without( paying| incurring)?|free of|zero)( an?| any)?( (early|termination|cancell?ation|exit|admin\w*|processing|hidden|extra|or|and))* (fee|charge)|\b(never|not|\w+n't)( be)? (charged?|pay|incur)\b[^.,;]{0,25}\b(fee|charge)|\bbalance\b[^.]{0,30}\b(paid back|refunded|returned)\b/i,
  },
  {
    kind: "noRefund",
    match: /\b(non[- ]?refundable|no (partial |pro[- ]?rated )?refunds?|(not|cannot|\w+n't)\b[^.,;]{0,25}\brefund(s|ed|able)?)\b/i,
  },
  {
    kind: "dataLoss",
    match: /\b((lose|losing|forfeit(s|ed)?|loss of)\b[^.]{0,30}\b(access|data|files?|history|credits?|points?|rewards?|content|benefits?)|(permanently |be |are |is )(deleted|erased|removed)|(credits?|points?|rewards?)\b[^.]{0,20}\b(expire|forfeited)|(benefits?|credits?|discounts?|cards?)\b[^.]{0,80}\b(no longer|will end|will be (deactivated|cancell?ed)))\b/i,
    unless: /\b(not|won'?t|never)\b[^.]{0,10}\b(lose|be deleted|forfeit)/i,
  },
  {
    kind: "confirm",
    match: /\b(confirm(ation)? (your |the )?(cancell?ation|request|by email|link)|confirmation (link|code)|click [^.]{0,30}\bagain\b|(continue|confirm) to cancel|finish cancell?ation|continue cancell?ing|^(tap|click|select|press|choose)\b[^.]{0,25}\b(confirm|yes|agree)\b|\band confirm\b|in the (window|pop-?up|dialog)[^.]{0,40}\b(continue|confirm)|(not|until)\b[^.]{0,40}\bconfirm(ed)?( it)?)\b/i,
    unless: /\b(receive|get|send you|we(?:'ll| will) (email|send))\b/i,
  },
];

const CANCEL = /\b(cancel\w*|terminat\w*|unsubscrib\w*|(end|close|stop|leave)(ing)? (an?|your|the|my) (account|membership|subscription|plan|contract|service|agreement)|quit)\b/i;
const MAX_QUOTE = 240;

/** `under`: soon after a heading about cancelling, or a heading inside its section. `about`: mentions it itself. */
type Line = { text: string; section: number; list: number; heading: boolean; under: boolean; about: boolean };

/** Strips markdown and splits into sentences, noting which sit under a heading about cancelling. */
export function lines(text: string): Line[] {
  const out: Line[] = [];
  let section = 0;
  let list = 0;
  let listing = false;
  let room = 0;
  /** Level of the heading about cancelling that we are under, or 0. */
  let topic = 0;
  const clean = text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/!\[[^\[\]]*\]\([^()]*\)/g, " ")
    .replace(/\[([^\[\]]*)\]\((?:[^()]|\([^()]*\))*\)/g, "$1")
    .replace(/<\/?[a-z][^<>]*>/gi, " ")
    .replace(/&nbsp;/g, " ").replace(/&(#39|rsquo|apos);/g, "'").replace(/&amp;/g, "&")
    .replace(/\\([^\w\s])/g, "$1");
  for (const raw of clean.split(/\n+/)) {
    const bare = raw.replace(/[*_`]+/g, "").replace(/[#>|]+/g, " ").replace(/\s+/g, " ").trim();
    if (!bare) continue;
    const heading = /^\s*(#{1,6}\s|\*\*[^*]+\*\*\s*$)/.test(raw) ||
      (bare.length <= 60 && !/[.!:,;]$/.test(bare) && /^(how\b.*\bcancel|cancell?(ing|ation)\b)/i.test(bare));
    if (heading) {
      section++;
      const level = /^\s*(#{1,6})\s/.exec(raw)?.[1].length ?? 7;
      // "On Android" under "How to cancel" is still about cancelling.
      const inside = topic > 0 && level > topic;
      if (CANCEL.test(bare)) topic = inside ? topic : level;
      else if (!inside) topic = 0;
      room = topic > 0 ? 25 : 0;
    }
    // A run of steps and the line that introduces it belong together.
    const item = /^\s*(?:[-+*•]|\d+[.)])\s+/.test(raw);
    if (item && !listing && out.length > 0 && out.at(-1)!.section === section) out.at(-1)!.list = ++list;
    else if (item && !listing) list++;
    listing = item;
    for (const part of bare.replace(/^(?:[-+•]|\d+[.)])\s+/, "").split(/(?<=[.!?])(?<!\b[ap]\.m\.)\s+(?=["“'(A-Z0-9])/)) {
      if (part.length < (item ? 5 : 12)) continue;
      out.push({ text: part, section, list: item ? list : 0, heading, under: room-- > 0, about: CANCEL.test(part) });
    }
  }
  return out;
}

/** Long legal sentences are cut to the part that set off the rule. */
function clip(text: string, at: number): string {
  if (text.length <= MAX_QUOTE) return text;
  const from = Math.max(0, Math.min(at - 80, text.length - MAX_QUOTE));
  const cut = text.slice(from, from + MAX_QUOTE);
  return (from > 0 ? "…" + cut.replace(/^\S*\s/, "") : cut).replace(/\s\S*$/, "") + (from + MAX_QUOTE < text.length ? "…" : "");
}

export type Reading = { mentionsCancel: boolean; hoops: Hoop[]; read: number };

export function readPolicy(text: string): Reading {
  const all = lines(text.slice(0, 120_000));
  // Rules are written with straight quotes. The swap is one for one, so positions still line up.
  const plain = all.map((l) => l.text.replace(/[\u2018\u2019\u02bc]/g, "'"));
  const hoops: Hoop[] = [];
  /** A sentence about cancelling beats one near it. A heading proves nothing by itself. */
  const steps = new Set(all.filter((line) => line.list && line.about).map((line) => line.list));
  const weight = (i: number) => {
    const beside = (j: number) => all[j]?.about && all[j].section === all[i].section;
    // "Cancellation fee and refunds" names a topic. It doesn't say there is a fee.
    if (all[i].heading) return 0;
    return all[i].about ? 3 : all[i].under || steps.has(all[i].list) || beside(i - 1) || beside(i + 1) ? 2 : 0;
  };
  for (const rule of RULES) {
    let best = -1;
    let score = 0;
    for (let i = 0; i < all.length && score < 3; i++) {
      if (!rule.match.test(plain[i]) || rule.unless?.test(plain[i])) continue;
      if (rule.itself && !all[i].about) continue;
      if (weight(i) > score) [best, score] = [i, weight(i)];
    }
    if (best >= 0) hoops.push({ kind: rule.kind, quote: clip(all[best].text, plain[best].search(rule.match)) });
  }
  return { mentionsCancel: all.some((l) => l.about), hoops, read: all.length };
}

/** `count` leaves out ordinary steps such as signing in. */
export function grade(count: number): { name: string; line: string } {
  if (count === 0) return { name: "Open door", line: "Nothing here gets in your way." };
  if (count === 1) return { name: "Sticky door", line: "One good push." };
  if (count <= 3) return { name: "Long corridor", line: "Bring a snack." };
  if (count <= 5) return { name: "Maze", line: "Leave a trail of string." };
  return { name: "Oubliette", line: "Built for people to be forgotten in." };
}
