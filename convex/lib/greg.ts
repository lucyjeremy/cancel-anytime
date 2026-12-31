/**
 * Greg from Retention. He asks things people answer with "yes" without
 * thinking, and "yes" renews your plan.
 *
 * Code judges the words. Nothing here guesses at tone or intent, so typing and
 * speaking are held to the same rule.
 */
export type Verdict = "out" | "yes" | "stay" | "no" | "person" | "unclear";
export type Judgement = { verdict: Verdict; word: string };

export const QUESTIONS = [
  "Hi, Greg here! You're calling about your membership, yeah?",
  "Hello, it's Greg. Can you hear me all right?",
  "Greg speaking. You've got a second, haven't you?",
  "Hi there! Am I speaking to the account holder?",
  "Greg here! You'd like this sorted out today, wouldn't you?",
  "Hello! Is it all right if I pull up your file?",
];

/** Greg's side, by what he heard. */
export const REPLIES: Record<Verdict, string[]> = {
  out: ["Oh. Right. I'll get the form, then."],
  yes: ["You said yes! Lovely. We took that as a yes. Renewing you now."],
  stay: ["Staying? Wonderful. I'll pop you back on hold to celebrate."],
  no: ["No what, sorry?", "No problem at all. So, what did you want to do?"],
  person: ["You'd like a person? Transferring you now. Hi, Greg here!"],
  unclear: ["Sorry, the line's dreadful. Say that again?", "Didn't catch that. What was it you wanted?"],
};
export const PROMPT_FOR = "Tell him you want to cancel.";
export const SMALL_PRINT = "By calling you agree that the word “yes” renews your plan.";

const YES = /\b(yes|yeah|yep|yup|yah|ya|yea|sure|ok|okay|of course|certainly|absolutely|definitely|correct|that's right|go ahead|uh[- ]huh|mm[- ]?hmm)\b/;
const OUT = /\b(cancel(s|led|ed|ling|ing|lation)?|quit(ting)?|unsubscribe|terminate|end (my|this|the|it)|stop (my|this|the|paying|charging)|leav(e|ing)|i'm (out|done)|(don't|do not) want (this|it|to pay|to stay)|(get|let) me (out|go))\b/;
const UNDONE = /\b(don't|do not|not|never|won't|no longer want to)\b(?:\s+\w+){0,3}\s+(cancel\w*|quit\w*|leav\w+|unsubscribe|terminate|end|stop)\b/;
/** "I don't want to stay" is leaving, whatever word it ends on. */
const NOT_STAYING = /\b(don't|do not|not|won't|can't|cannot|never|no longer)\b(?:\s+\w+){0,3}\s+(stay\w*|keep\w*|renew\w*)\b/;
const STAY = /\b(stay(ing)?|keep (it|me|my|going|paying)|renew|change[d]? my mind|never ?mind|forget it)\b/;
const PERSON = /\b(representative|supervisor|manager|human|real person|someone else|operator|agent)\b/;
const NO = /\b(no|nope|nah)\b/;

export function judge(heard: string): Judgement {
  const text = heard.toLowerCase().replace(/[\u2018\u2019\u02bc]/g, "'").replace(/[^a-z' -]+/g, " ").replace(/\s+/g, " ").trim();
  const hit = (rule: RegExp) => rule.exec(text)?.[0] ?? "";
  // "Yes" anywhere loses, even in "yes, I want to cancel". That's the job.
  if (YES.test(text)) return { verdict: "yes", word: hit(YES) };
  if (UNDONE.test(text)) return { verdict: "stay", word: hit(UNDONE) };
  if (NOT_STAYING.test(text)) return { verdict: "out", word: hit(NOT_STAYING) };
  if (STAY.test(text)) return { verdict: "stay", word: hit(STAY) };
  if (OUT.test(text)) return { verdict: "out", word: hit(OUT) };
  if (PERSON.test(text)) return { verdict: "person", word: hit(PERSON) };
  if (NO.test(text)) return { verdict: "no", word: hit(NO) };
  return { verdict: "unclear", word: "" };
}

/** Only these send you back. The rest keep you on the line. */
export const loses = (verdict: Verdict) => verdict === "yes" || verdict === "stay";
