import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { Missing } from "./App";
import { Copy, Failure, Link, Sheet } from "./parts";
import { GATE_NAMES, go, message, seconds, useNow, useOffset } from "./util";

type View = NonNullable<FunctionReturnType<typeof api.runs.get>>;
type Gate = NonNullable<View["gate"]>;

export function RunPage({ run }: { run: string }) {
  const view = useQuery(api.runs.get, { run });
  if (view === undefined) return <main className="desk narrow"><Sheet><p className="waiting">Printing your form…</p></Sheet></main>;
  if (!view) return <Missing />;
  return <main className="desk narrow"><Play run={run as Id<"runs">} view={view} /></main>;
}

export function Play({ run, view, after }: { run: Id<"runs">; view: View; after?: ReactNode }) {
  const send = useMutation(api.runs.answer);
  const offset = useOffset();
  const now = useNow(offset, view.status === "running");
  const [stamp, setStamp] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!stamp) return;
    const id = setTimeout(() => setStamp(""), 900);
    return () => clearTimeout(id);
  }, [stamp]);

  if (view.status !== "running") return <Ending view={view} after={after} />;

  const wait = view.startAt - now;
  // Until the clocks agree, don't show a step that may not have started.
  if (offset === null || wait > 0) {
    return <Sheet copies className="countdown"><p className="lead">Pens ready</p><p className="figure huge">{offset === null ? "…" : Math.ceil(wait / 1000)}</p></Sheet>;
  }

  async function answer(value: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await send({ run, step: view.step, answer: value });
      if (result === "back") setStamp("Welcome back!");
    } catch (e) {
      setError(message(e));
    }
    setBusy(false);
  }

  const left = Math.min(60_000, Math.max(0, view.deadline - now));
  const gate = view.gate!;
  return (
    <>
      <Timer left={left} />
      <Sheet copies className={`gate at-${gate.kind}`}>
        <div className="gatehead">
          <span>{view.levelName}</span>
          <span>Step {view.step + 1} of {view.total}</span>
        </div>
        <div className="progress" aria-hidden="true">
          {Array.from({ length: view.total }, (_, i) => <i key={i} className={i < view.step ? "done" : ""} />)}
        </div>
        <GateBody key={`${view.step}-${view.wrong}`} gate={gate} run={run} holdAt={view.holdAt} now={now} busy={busy} answer={answer} />
        {gate.quote && <p className="quote"><b>{gate.hoop}.</b> Their words: “{gate.quote}”</p>}
        <Failure>{error}</Failure>
        <div role="status">{stamp && <span className="stamp small">{stamp}</span>}</div>
      </Sheet>
      {after}
    </>
  );
}

function Timer({ left }: { left: number }) {
  const digits = (Math.floor(left / 100) / 10).toFixed(1).padStart(4, "0");
  return (
    <div className={`timer ${left < 10_000 ? "late" : ""}`} role="timer" aria-label={`${Math.ceil(left / 1000)} seconds until you are charged`}>
      <span aria-hidden="true">$49.99 due in</span>
      <span className="digits" aria-hidden="true">{[...digits].map((d, i) => (d === "." ? <b key={i}>.</b> : <i key={i}>{d}</i>))}</span>
    </div>
  );
}

function GateBody({ gate, run, holdAt, now, busy, answer }: {
  gate: Gate; run: Id<"runs">; holdAt: number | null; now: number; busy: boolean; answer: (v: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [text, setText] = useState("");
  // Move focus with the player so keyboards and screen readers keep up.
  useEffect(() => heading.current?.focus({ preventScroll: true }), []);

  return (
    <>
      <h1 className="title" ref={heading} tabIndex={-1}>{gate.title}</h1>
      <p className="lead">{gate.body}</p>
      {gate.kind === "hold" && <Hold run={run} need={gate.holdMs!} holdAt={holdAt} now={now} done={() => answer("held")} />}
      {gate.phrase && (
        <form onSubmit={(e) => { e.preventDefault(); answer(text); }}>
          <p className="phrase" id="phrase">{gate.phrase}</p>
          <label className="field">Your letter
            <input value={text} onChange={(e) => setText(e.target.value)} autoComplete="off" autoCorrect="off"
              autoCapitalize="none" spellCheck={false} aria-describedby="phrase" onPaste={(e) => e.preventDefault()} />
          </label>
          <button className="btn solid" disabled={busy || !text.trim()}>Post letter</button>
        </form>
      )}
      {gate.options && (
        <div className={`options ${gate.kind}`}>
          {gate.options.map((o) => (
            <button key={o.id} disabled={busy} onClick={() => answer(o.id)} className={o.loud ? "btn solid big" : "quiet"}>{o.label}</button>
          ))}
        </div>
      )}
    </>
  );
}

function Hold({ run, need, holdAt, now, done }: { run: Id<"runs">; need: number; holdAt: number | null; now: number; done: () => void }) {
  const hold = useMutation(api.runs.hold);
  const down = useRef(false);
  const tried = useRef(0);
  const set = (next: boolean) => {
    if (down.current === next) return;
    down.current = next;
    void hold({ run, down: next }).catch(() => {});
  };
  const share = holdAt === null ? 0 : Math.min(1, (now - holdAt) / need);

  useEffect(() => {
    // The server decides. Ask again every half second in case the clocks differ a little.
    if (share >= 1 && down.current && now - tried.current > 500) {
      tried.current = now;
      done();
    }
  }, [share, now, done]);
  useEffect(() => {
    const up = () => set(false);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    addEventListener("blur", up);
    return () => { removeEventListener("pointerup", up); removeEventListener("pointercancel", up); removeEventListener("blur", up); };
  });

  return (
    <button
      className="hold"
      onPointerDown={() => set(true)}
      onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); set(true); } }}
      onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") set(false); }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <i style={{ transform: `scaleX(${share})` }} />
      <span>{share >= 1 ? "Connecting you…" : holdAt !== null ? "You are number 1 in the queue" : "Hold the line"}</span>
    </button>
  );
}

function Ending({ view, after }: { view: View; after?: ReactNode }) {
  const start = useMutation(api.runs.start);
  const [error, setError] = useState("");
  const won = view.status === "escaped";
  const home = `${location.origin}/s/${view.level}`;
  const boast = won
    ? `I cancelled ${view.levelName} in ${seconds(view.ms!)}. ${home}`
    : `${view.levelName} charged me $49.99. I got stuck at step ${view.step + 1} of ${view.total}. ${home}`;
  return (
    <>
      <Sheet tone={won ? "white" : "pink"} copies={won} className="ending">
        <div role="status"><span className={`stamp ${won ? "ok" : ""}`}>{won ? "Cancelled" : "Charged $49.99"}</span></div>
        <h1 className="title">{won ? `You left ${view.levelName}` : "Thank you for staying"}</h1>
        <p className="lead">
          {won
            ? <>It took {seconds(view.ms!)}. {view.wrong === 0 ? "You didn't put a foot wrong." : `They pulled you back ${view.wrong} ${view.wrong === 1 ? "time" : "times"}.`}</>
            : <>Time ran out at step {view.step + 1} of {view.total}: {GATE_NAMES[view.stuckOn].toLowerCase()}. The charge was booked the moment you started.</>}
        </p>
        <dl className="bill">
          <div><dt>Customer</dt><dd>{view.player}</dd></div>
          <div><dt>Steps cleared</dt><dd>{view.step} of {view.total}</dd></div>
          <div><dt>Wrong turns</dt><dd>{view.wrong}</dd></div>
          <div className="total"><dt>Amount due</dt><dd>{won ? "$0.00" : "$49.99"}</dd></div>
        </dl>
        <div className="row">
          {!after && (
            <button className="btn solid big" onClick={() => start({ level: view.level }).then((id) => go(`/run/${id}`), (e) => setError(message(e)))}>
              {won ? "Go again" : "Try to cancel again"}
            </button>
          )}
          <Copy text={boast} label="Copy result" />
          <Link to={`/s/${view.level}`}>See their policy</Link>
          <Link to="/">Front desk</Link>
        </div>
        <Failure>{error}</Failure>
      </Sheet>
      {after}
    </>
  );
}
