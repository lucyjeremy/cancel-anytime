# How often the reader is wrong

The rules in `convex/lib/policy.ts` look for 14 kinds of hoop in a cancellation page. We tested them on 39
real help pages, read on 31 December 2026.

| Pages | Rules | Hoops on the pages | Found | Missed | Wrongly reported |
| --- | --- | --- | --- | --- | --- |
| 14, never seen before | version 5 | 58 | 34 (59%) | 24 | 6 |
| 14 more, never seen before | version 6 | 55 | 37 (67%) | 18 | 9 |
| 11 more, never seen before | version 9 | 45 | **32 (71%)** | 13 | **4** |
| The first 28 again, after fixing what they got wrong | version 9 | 113 | 91 | 22 | 6 |

The third row is the one to trust. Version 9 is what the site runs, and it hasn't been changed since. On a page
it has not met, expect it to find about seven hoops in ten, and about one finding in nine to be wrong. The sets
are small, so a different 11 pages would give a somewhat different number. The last row is only practice, because
the rules were changed after reading those pages. (Four pages in the second row belong to companies that also had
a page in the first.)

A plain search for the same words, without the exceptions or the reading of headings and lists, found 33 with
11 wrong on the first set, 33 with 13 wrong on the second and 29 with 7 wrong on the third.

## How it was done

1. The page text was saved without running the rules.
2. Two AI readers, who were not shown the rules, each listed the hoops on every page with the sentence that
   shows it. They worked apart and disagreed twice over the three sets. A third reader settled those.
3. Those answers were committed. Then the rules were run once, and the result was committed as it came out.
   The order is in the Git history: `2434e57` then `b03935f`, `8e9f397` then `fc98280`, and `f382786` then `129a8b4`.

The answers were set by AI, not by people, and the same project wrote the rules. The pages belong to their
companies, so this repository holds their addresses, a hash of the text and the quoted sentences, not the pages.

Every miss and every wrong finding is listed in `tests/accuracy/expected.result-v5.json`,
`tests/accuracy/expected-2.result-v6.json` and `tests/accuracy/expected-3.result-v9.json`.

The five companies on the front page were also read by eye. That found three wrong findings, which are listed
and left out in `convex/lib/featured.ts`.

## What they still get wrong

- "The week before delivery" is a notice period to a person, but not to a rule that looks for a number.
- "Contact us to submit a request" is missed when the sentence doesn't mention cancelling, because "contact us"
  sits at the foot of nearly every page.
- A sentence about something else can use the right words. One page's "two weeks in advance" was about
  newspaper deliveries.
