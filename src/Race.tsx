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
  const race = useQuery(api.races.get, { code, key });
  const view = useQuery(api.runs.get, race?.run ? { run: race.run } : "skip");
  const join = useMutation(api.races.join);
  const start = useMutation(api.races.go);
  const [error, setError] = useState("");
  const exists = !!race;

  useEffect(() => {
    if (exists) join({ code, key }).catch((e) => setError(message(e)));
  }, [exists, code, key, join]);

  if (race === undefined) return <main className="desk narrow"><Sheet><p className="waiting">Finding the race…</p></Sheet></main>;
  if (!race) return <Missing />;

  const board = (
    <Sheet tone="canary">
      <h2>{race.startAt ? "The race" : "In the waiting room"}</h2>
      <ul className="racers">
        {race.racers.map((r) => (
          <li key={r.player} className={r.you ? "you" : ""}>
            <span><b>{r.player}</b>{r.you && " (you)"}</span>
            {r.total > 0 && <span className="track"><i className={r.status ?? ""} style={{ width: `${(r.step / r.total) * 100}%` }} /></span>}
            {r.total > 0 && <span className="num">{r.status === "escaped" ? seconds(r.ms!) : r.status === "charged" ? "Charged" : `${r.step}/${r.total}`}</span>}
          </li>
        ))}
      </ul>
    </Sheet>
  );

  if (race.startAt) {
    return (
      <main className="desk narrow">
        {race.run && view ? <Play run={race.run as Id<"runs">} view={view} after={board} /> : (
          <>
            {!race.run && <Sheet><h1 className="title">This race has started</h1><p className="lead">You can watch, or <Link to={`/s/${race.level}`}>start your own</Link>.</p></Sheet>}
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
        <p className="phrase">{location.host}/race/{code}</p>
        <div className="row">
          <Copy text={location.href} label="Copy link" />
          {race.isHost
            ? <button className="btn solid big" onClick={() => start({ code, key }).catch((e) => setError(message(e)))}>Start for {race.racers.length === 1 ? "just me" : `all ${race.racers.length}`}</button>
            : <p>Waiting for the host to start.</p>}
        </div>
        <Failure>{error}</Failure>
      </Sheet>
      {board}
    </main>
  );
}
