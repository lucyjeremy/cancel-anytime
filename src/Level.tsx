import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { planGates } from "../convex/lib/gates";
import { counted, grade, GROUPS, HOOPS } from "../convex/lib/policy";
import { Missing } from "./App";
import { Copy, Failure, Link, Sheet } from "./parts";
import { lastRun } from "./account";
import { go, message, playerKey, seconds, useOffset } from "./util";

const day = (at: number) => new Date(at).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });

export function LevelPage({ slug }: { slug: string }) {
  const level = useQuery(api.levels.get, { slug });
  const history = useQuery(api.levels.history, level?.url ? { url: level.url } : "skip");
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
        {history && history.checkedAt && (
          <p className="small">
            Read {history.times === 1 ? "once" : `${history.times} times`}, last on {day(history.checkedAt)}.{" "}
            {history.times > 1 && history.changes.length === 0 && `Nothing has changed since ${day(history.since!)}.`}
            {history.latest !== slug && <> <Link to={`/s/${history.latest}`}>See the latest reading</Link></>}
          </p>
        )}
        {history?.changes.map((change) => (
          <div key={change.at} className="change">
            <h2 className="group">Changed by {day(change.at)}</h2>
            {change.added.map((h) => <p key={h.quote}><b>New:</b> “{h.quote}”</p>)}
            {change.dropped.map((h) => <p key={h.quote}><b>Gone:</b> <s>“{h.quote}”</s></p>)}
          </div>
        ))}
        <div className="row">
          <button className="btn solid big" disabled={busy} onClick={act(async () => `/run/${await start({ level: slug, again: lastRun() })}`)}>Start cancelling</button>
          <button className="btn big" disabled={busy} onClick={act(async () => `/race/${await open({ level: slug, key: playerKey() })}`)}>Race friends</button>
          {level.source !== "sample" && <Copy text={location.href} label="Copy link" />}
        </div>
        <Failure>{error}</Failure>
        {level.url && level.hoops.length > 0 && (
          <details>
            <summary>Leave it for real</summary>
            <ol className="todo">
              {level.hoops.map((h) => <li key={h.kind}><label><input type="checkbox" /> <span><b>{HOOPS[h.kind].label}.</b> “{h.quote}”</span></label></li>)}
            </ol>
            <p className="small">
              These are the page's own sentences, not advice. Start from <a href={level.url} rel="noreferrer nofollow" target="_blank">their page</a>,
              and keep whatever they send you as proof.
            </p>
          </details>
        )}
        {level.source !== "sample" && (
          <p className="muted small">
            Playing this doesn't cancel anything for real. Fixed rules picked these sentences. On pages they had never seen, they missed about three hoops
            in ten and one finding in nine was wrong (<a href="https://github.com/lucyjeremy/cancel-anytime/blob/main/docs/accuracy.md" target="_blank" rel="noreferrer">how we checked</a>).
            Read the page itself before you rely on this.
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
