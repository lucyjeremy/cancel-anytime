import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { planGates } from "../convex/lib/gates";
import { counted, grade, GROUPS, HOOPS } from "../convex/lib/policy";
import { Missing } from "./App";
import { Copy, Failure, Link, Sheet } from "./parts";
import { lastRun } from "./account";
import { go, message, playerKey, seconds, useOffset } from "./util";

export function LevelPage({ slug }: { slug: string }) {
  const level = useQuery(api.levels.get, { slug });
  const fastest = useQuery(api.office.fastest, { level: slug });
  const start = useMutation(api.runs.start);
  useOffset();
  const open = useMutation(api.races.open);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (level === undefined) return <main className="desk narrow"><Sheet><p className="waiting">Finding the file…</p></Sheet></main>;
  if (!level) return <Missing />;
  const count = counted(level.hoops);
  const verdict = grade(count);
  const real = level.source !== "sample";
  const steps = planGates(level.hoops, real).length;

  const act = (work: () => Promise<string>) => async () => {
    setBusy(true);
    setError("");
    try { go(await work()); } catch (e) { setError(message(e)); setBusy(false); }
  };

  return (
    <main className="desk narrow">
      <Link to="/" className="back">Front desk</Link>
      <Sheet copies>
        <h1 className="title">{level.name}</h1>
        {level.url
          ? <p className="muted source">Read from <a href={level.url} rel="noreferrer nofollow" target="_blank">{level.url}</a></p>
          : <p className="muted">{level.tagline}</p>}
        <p className="verdict">
          <b>{verdict.name}.</b> {count > 0 && `${count} ${count === 1 ? "hoop" : "hoops"} found. `}{verdict.line}{" "}
          {`${steps} ${steps === 1 ? "step" : "steps"} to play.`}
        </p>
        {(["way", "cost", "ordinary"] as const).map((group) => {
          const found = level.hoops.filter((h) => HOOPS[h.kind].group === group);
          return found.length > 0 && (
            <section key={group}>
              <h2 className="group">{GROUPS[group]}</h2>
              <dl className="hoops">
                {found.map((h) => <div key={h.kind}><dt>{HOOPS[h.kind].label}</dt><dd>“{h.quote}”</dd></div>)}
              </dl>
            </section>
          );
        })}
        <div className="row">
          <button className="btn solid big" disabled={busy} onClick={act(async () => `/run/${await start({ level: slug, again: lastRun() })}`)}>Start cancelling</button>
          <button className="btn big" disabled={busy} onClick={act(async () => `/race/${await open({ level: slug, key: playerKey() })}`)}>Race friends</button>
          {level.source !== "sample" && <Copy text={location.href} label="Copy link" />}
        </div>
        <Failure>{error}</Failure>
        {level.source !== "sample" && (
          <p className="muted small">
            Playing this doesn't cancel anything for real. Fixed rules picked these sentences, so they can miss things or misread them. Check the page itself
            before you rely on this.
          </p>
        )}
      </Sheet>
      {fastest && fastest.length > 0 && (
        <Sheet tone="canary">
          <h2>Fastest exits</h2>
          <ol className="fastest">
            {fastest.map((f, i) => <li key={i}><b>{f.player}</b> <span className="num">{seconds(f.ms)}</span></li>)}
          </ol>
        </Sheet>
      )}
    </main>
  );
}
