# How often the reader is wrong

The rules in `convex/lib/policy.ts` look for 14 kinds of hoop in a cancellation page. We tested them on 28
real help pages from 24 companies, read on 31 December 2026.

| Pages | Rules | Hoops on the pages | Found | Missed | Wrongly reported |
| --- | --- | --- | --- | --- | --- |
| 14, never seen before | version 5 | 58 | 34 (59%) | 24 | 6 |
| 14 more, never seen before | version 6 | 55 | **37 (67%)** | 18 | **9** |
| All 28, after fixing what they got wrong | version 8 | 113 | 93 | 20 | 6 |

The second row is the honest one. (Four of its pages belong to companies that also had a page in the first row.) On a page they have not met, expect the rules to find about two hoops in
three, and about one finding in five to be wrong. The last row is only practice, because the rules were
changed after reading those pages.

A plain search for the same words, without the exceptions or the reading of headings and lists, found 33 with
11 wrong on the first set and 33 with 13 wrong on the second.

## How it was done

1. The page text was saved without running the rules.
2. Two AI readers, who were not shown the rules, each listed the hoops on every page with the sentence that
   shows it. They worked apart and disagreed once. A third reader settled that one.
3. Those answers were committed. Then the rules were run once, and the result was committed as it came out.
   The order is in the Git history: `2434e57` then `b03935f`, and `8e9f397` then `fc98280`.

The answers were set by AI, not by people, and the same project wrote the rules. The pages belong to their
companies, so this repository holds their addresses, a hash of the text and the quoted sentences, not the pages.

Every miss and every wrong finding is listed in `tests/accuracy/expected.result-v5.json` and
`tests/accuracy/expected-2.result-v6.json`.

## What they still get wrong

- "The week before delivery" is a notice period to a person, but not to a rule that looks for a number.
- "Contact us to submit a request" is missed when the sentence doesn't mention cancelling, because "contact us"
  sits at the foot of nearly every page.
- A sentence about something else can use the right words. One page's "two weeks in advance" was about
  newspaper deliveries.
