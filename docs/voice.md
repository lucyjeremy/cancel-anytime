# How well Greg hears

Measured on the live deployment, 31 December 2026 (UTC), with AssemblyAI's sync API and `universal-3-5-pro`.

## What he makes of it

We wrote 40 things a person might say, with the verdict a fair listener would give, and committed the list
(`89fa927`) before any of it was spoken. Then each line was spoken once and heard once.

| | |
| --- | --- |
| Lines judged as expected | **37 of 40** |
| Lines with a "yes" in them, caught | 10 of 10 |
| Lines without one that renewed the plan anyway | 0 |

The three he got wrong were all treated as "say that again?", which costs the player nothing:

- "End my membership." was heard as "And my membership."
- "Get me out of here." and "I don't want this any more." were heard correctly, but the word list didn't know
  them. It does now. The table is from before that.

The voices were synthetic, made with AssemblyAI's own text-to-speech in three voices. Every other line had hiss
added. Real people with accents in loud rooms will do worse, and we have not measured that.

Every line and what was heard: `tests/voice/result.json`. To repeat it: `node tests/voice/run.mjs`.

## How long he takes

One 3.9-second recording, sent 18 times, sent the way the game sends them, from outside: typically **0.25 seconds**
until the verdict was back, 0.29 at the slowest. In a browser it took 0.8 seconds from letting go of the button to
seeing the result, which includes turning the recording into WAV.

## What happens to your voice

The browser records only while you hold the button, for 5 seconds at most. The sound goes to a Convex action,
from there to AssemblyAI, and is not stored or logged by us. The run keeps the word that decided it, not the
sentence.
