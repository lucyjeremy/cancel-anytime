import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import type { Id } from "../convex/_generated/dataModel";
import { api } from "../convex/_generated/api";
import { Missing } from "./App";
import { Copy, Failure, Link, Sheet } from "./parts";
import { Play } from "./Run";
import { message, playerKey, seconds, useOffset } from "./util";

export function RacePage({ code }: { code: string }) {
  const [key] = useState(playerKey);
  useOffset();
  const race = useQuery(api.races.board, { code });
  const me = useQuery(api.races.mine, { code, key });
  const view = useQuery(api.runs.get, me?.run ? { run: me.run } : "skip");
  const join = useMutation(api.races.join);
  const start = useMutation(api.races.go);
  const [error, setError] = useState("");
  const exists = !!race;

  useEffect(() => {
    if (exists) join({ code, key }).catch((e) => setError(message(e)));
  }, [exists, code, key, join]);

  if (race === undefined || me === undefined) return <main className="desk narrow"><Sheet><p className="waiting">Finding the race…</p></Sheet></main>;
  if (!race) return <Missing />;

  const begin = () => {
    setError("");
    start({ code, key }).catch((e) => setError(message(e)));
  };
  const over = race.racers.every((r) => r.status === "escaped" || r.status === "charged");
  // Out first, then whoever got furthest.
  const ranked = [...race.racers].sort((x, y) =>
    Number(y.status === "escaped") - Number(x.status === "escaped") ||
    (x.status === "escaped" ? x.ms! - y.ms! : y.step - x.step));

  const board = (
    <Sheet tone="canary" className={race.startAt && !over ? "board live" : "board"}>
      <h2>{!race.startAt ? "In the waiting room" : over ? "Final order" : "The race"}</h2>
      <ol className="racers">
        {ranked.map((r, i) => (
          <li key={r.id}>
            <span><b>{r.player}</b>{r.id === me?.id && " (you)"}{i === 0 && r.status === "escaped" && <strong className="first">1st</strong>}</span>
            {r.total > 0 && <span className="track"><i className={r.status ?? ""} style={{ width: `${(r.step / r.total) * 100}%` }} /></span>}
            {r.total > 0 && <span className="num">{r.status === "escaped" ? seconds(r.ms!) : r.status === "charged" ? "Charged" : `${r.step}/${r.total}`}</span>}
          </li>
        ))}
      </ol>
      {race.startAt && over && me && (me.host
        ? <button className="btn solid" onClick={begin}>Race again</button>
        : <p>Stay here. The host can start another.</p>)}
      {race.startAt && <Failure>{error}</Failure>}
    </Sheet>
  );

  if (race.startAt) {
    return (
      <main className="desk narrow">
        {me?.run && view ? <Play key={me.run} run={me.run as Id<"runs">} view={view} after={board} /> : (
          <>
            {!me?.run && <Sheet><h1 className="title">This race has started</h1><p className="lead">You can watch, or <Link to={`/s/${race.level}`}>start your own</Link>.</p></Sheet>}
            {board}
          </>
        )}
      </main>
    );
  }
  return (
    <main className="desk narrow">
      <Link to={`/s/${race.level}`} className="back">{race.levelName}</Link>
      <Sheet copies>
        <h1 className="title">Race to leave {race.levelName}</h1>
        <p className="lead">Everyone gets the same steps with the same traps. Send this link to up to 7 friends.</p>
        <p className="address">{location.host}/race/{code}</p>
        <div className="row">
          <Copy text={location.href} label="Copy link" />
          {me?.host
            ? <button className="btn solid big" onClick={begin}>Start for {race.racers.length === 1 ? "just me" : `all ${race.racers.length}`}</button>
            : <p>Waiting for the host to start.</p>}
        </div>
        <Failure>{error}</Failure>
      </Sheet>
      {board}
    </main>
  );
}
