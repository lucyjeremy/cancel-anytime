import { useEffect, useRef, useState, type ReactNode } from "react";
import { useConvexConnectionState, useMutation, useQuery } from "convex/react";
import * as Sentry from "@sentry/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "../convex/_generated/api";
import type { Id } from "../convex/_generated/dataModel";
import { Missing } from "./App";
import { leftAt, remember, settle, useAccount, useWalkout } from "./account";
import { Copy, Failure, Link, Mute, Sheet } from "./parts";
import { Badge, Call, useGregSays } from "./Greg";
import { Prove } from "./Prove";
import * as sound from "./sound";
import { dollars, clock, gateName, go, message, seconds, useNow, useOffset } from "./util";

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
  const waitingSince = useConvexConnectionState().timeOfOldestInflightRequest;
  // Which mistake the note is about. It waits for that mistake to arrive, so it never names the old step.
  const [mistake, setMistake] = useState(0);
  const back = mistake > 0 && view.wrong === mistake;
  const [slip, setSlip] = useState(-1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const renewed = back && view.heard && (view.heard.verdict === "yes" || view.heard.verdict === "stay") ? view.heard : null;
  const gloating = useGregSays(renewed?.reply ?? "", view.wrong);
  const running = view.status === "running";
  const wasRunning = useRef(running);
  useEffect(() => remember(run), [run]);
  useWalkout(run, running, offset);

  const left = Math.min(60_000, Math.max(0, view.deadline - now));
  const count = Math.ceil(left / 1000);
  const started = offset !== null && view.startAt + 200 <= now;
  useEffect(() => {
    if (running && started && count <= 10) sound.tick(count <= 5);
  }, [running, started, count]);
  useEffect(() => {
    if (!running) return;
    document.title = started ? `${count}s until $49.99` : "Cancel Anytime";
    return () => void (document.title = "Cancel Anytime");
  }, [running, started, count]);
  // Charged in a tab nobody is looking at: say so in the title until they look.
  useEffect(() => {
    if (running || !wasRunning.current || view.status !== "charged" || !document.hidden) return;
    document.title = "$49.99 charged";
    const look = () => document.hidden || (document.title = "Cancel Anytime");
    document.addEventListener("visibilitychange", look);
    return () => document.removeEventListener("visibilitychange", look);
  }, [running, view.status]);

  if (!running) return <Ending run={run} view={view} after={after} />;

  // Clocks agree to within a network hop. Open the form a touch late, never early.
  const wait = view.startAt + 200 - now;
  if (offset !== null && wait > 0 && !view.race) return <Welcome view={view} />;
  // Until the clocks agree, don't show a step that may not have started.
  if (offset === null || wait > 0) {
    return <Sheet copies className="countdown"><p className="lead">Pens ready</p><p className="figure huge">{offset === null ? "…" : Math.ceil(wait / 1000)}</p></Sheet>;
  }

  async function answer(value: string) {
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const result = await Sentry.startSpan({ name: `answer ${gate.kind}`, op: "game.answer" }, async (span) => {
        const outcome = await send({ run, step: view.step, answer: value });
        span.setAttribute("outcome", outcome);
        return outcome;
      });
      if (result === "back") sound.stamp();
      if (result === "through") sound.paper();
      if (result !== "ignored") setMistake(result === "back" ? view.wrong + 1 : 0);
    } catch (e) {
      setError(message(e));
    }
    setBusy(false);
  }

  const gate = view.gate!;
  if (now - view.deadline > 1000) {
    return <Sheet copies className="countdown"><p className="lead">Checking with billing…</p></Sheet>;
  }
  const quiet = waitingSince !== null && Date.now() - waitingSince.getTime() > 2500;
  return (
    <>
      <Timer left={left} />
      <Prove run={run} />
      <p role="status" className="quietline">{quiet && "The line's gone quiet. Reconnecting. The clock is still running."}</p>
      <Sheet copies className={`gate at-${gate.kind}`}>
        <div className="gatehead">
          <span>{view.levelName}</span>
          <span>Step {view.step + 1} of {view.total}</span>
        </div>
        <div className="progress" aria-hidden="true">
          {Array.from({ length: view.total }, (_, i) => <i key={i} className={i < view.step ? "done" : ""} />)}
        </div>
        <div role="status" className="backnote">
          {back && (
            <p key={view.wrong}>
              <b className="stamp small">Welcome back!</b>{" "}
              {renewed ? <>Greg heard “{renewed.word}”. That renews your plan.</> : "Wrong one."}{" "}
              You're on step {view.step + 1} and the answers have moved.
            </p>
          )}
          {renewed && (
            <div className="caller gloat" key={`greg-${view.wrong}`}>
              <Badge mood="thrilled" talking={gloating} />
              <p className="says">{renewed.reply}</p>
            </div>
          )}
        </div>
        {gate.kind === "call"
          ? <Call key={`${view.step}-${view.wrong}`} run={run} step={view.step} question={gate.title} heard={view.heard} back={() => setMistake(view.wrong + 1)} />
          : <GateBody key={`${view.step}-${view.wrong}`} gate={gate} run={run} holdAt={view.holdAt} now={now} busy={busy} answer={answer} />}
        {gate.trick === "slip" && slip !== view.step && <Slip shut={() => setSlip(view.step)} keep={() => answer("keep")} busy={busy} />}
        {gate.quote
          ? <p className="quote"><b>{gate.hoop}.</b> Their words: “{gate.quote}”{view.real && " The joke is ours."}{gate.kind === "call" && view.real && " Greg works for us, not for them."}</p>
          : <p className="quote"><b>House step.</b> We added this one.</p>}
        <Failure>{error}</Failure>
      </Sheet>
      {after}
    </>
  );
}

/** One click and you're in. */
function Welcome({ view }: { view: View }) {
  useEffect(() => sound.welcome(), []);
  return (
    <Sheet copies className="countdown welcome">
      <div><span className="stamp ok">Member</span></div>
      <p className="lead" role="status">Joined in one click. Welcome to {view.levelName}, {view.player}!</p>
      <p>First payment: $49.99, in 60 seconds.</p>
    </Sheet>
  );
}

/** Slides over the form a moment after you start reading it. */
function Slip({ shut, keep, busy }: { shut: () => void; keep: () => void; busy: boolean }) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => { setShown(true); sound.paper(); }, 900);
    return () => clearTimeout(id);
  }, []);
  if (!shown) return null;
  return (
    <div className="slip" role="dialog" aria-label="Wait! An offer from Greg">
      <p className="title">Wait!</p>
      <p>Greg has found you a tote bag.</p>
      <button className="btn solid big" disabled={busy} onClick={keep}>Keep me, and the bag</button>
      <button className="quiet" onClick={shut}>Close this and carry on</button>
    </div>
  );
}

function Timer({ left }: { left: number }) {
  const digits = (Math.floor(left / 100) / 10).toFixed(1).padStart(4, "0");
  return (
    <div className={`timer ${left < 10_000 ? "late" : ""}`} role="timer" aria-label={`${Math.ceil(left / 1000)} seconds until you are charged`}>
      <span><span aria-hidden="true">$49.99 due in</span> <Mute /></span>
      <span className="digits" aria-hidden="true">{[...digits].map((d, i) => (d === "." ? <b key={i}>.</b> : <i key={i}>{d}</i>))}</span>
    </div>
  );
}

function GateBody({ gate, run, holdAt, now, busy, answer }: {
  gate: Gate; run: Id<"runs">; holdAt: number | null; now: number; busy: boolean; answer: (v: string) => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  const [text, setText] = useState("");
  // The invented companies celebrate too early. The clock above is still running.
  const fake = gate.kind === "confirm" && gate.options!.length === 3;
  useEffect(() => { if (fake) sound.free(); }, [fake]);
  // Move focus with the player so keyboards and screen readers keep up.
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    scrollTo(0, 0);
  }, []);

  return (
    <>
      {fake && <div aria-hidden="true"><span className="stamp ok">Cancelled</span></div>}
      <h1 className="title" ref={heading} tabIndex={-1}>{gate.title}</h1>
      <p className="lead">{gate.body}</p>
      {fake && <dl className="bill"><div className="total"><dt>Amount due</dt><dd>$49.99*</dd></div></dl>}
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
  // For anyone who can't press and hold: one tap on, one tap off, same wait.
  const [handsFree, setHandsFree] = useState(false);
  const tried = useRef(0);
  const set = (next: boolean) => {
    if (down.current === next) return;
    down.current = next;
    if (next) sound.startHold();
    else sound.stopHold();
    void hold({ run, down: next }).catch(() => {});
  };
  useEffect(() => sound.stopHold, []);
  const share = holdAt === null ? 0 : Math.min(1, (now - holdAt) / need);

  useEffect(() => {
    // The server decides. Ask again every half second in case the clocks differ a little.
    if (share >= 1 && down.current && now - tried.current > 500) {
      tried.current = now;
      done();
    }
  }, [share, now, done]);
  useEffect(() => {
    const up = () => handsFree || set(false);
    addEventListener("pointerup", up);
    addEventListener("pointercancel", up);
    addEventListener("blur", up);
    return () => { removeEventListener("pointerup", up); removeEventListener("pointercancel", up); removeEventListener("blur", up); };
  });

  return (
    <div className="holdbox">
    <button
      className="hold"
      onPointerDown={() => set(true)}
      onKeyDown={(e) => { if (e.key === " " || e.key === "Enter") { e.preventDefault(); set(true); } }}
      onKeyUp={(e) => { if (e.key === " " || e.key === "Enter") set(handsFree); }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <i style={{ transform: `scaleX(${share})` }} />
      <span>{share >= 1 ? "Nearly there…" : holdAt !== null ? "You are number 1 in the queue" : "Press and hold"}</span>
    </button>
    <button className="textlink" aria-pressed={handsFree} onClick={() => { setHandsFree(!handsFree); set(!handsFree); }}>
      {handsFree ? "Holding for you. Tap to let go" : "Can't hold? Tap once instead"}
    </button>
    </div>
  );
}

function Ending({ run, view, after }: { run: Id<"runs">; view: View; after?: ReactNode }) {
  const account = useAccount();
  const [away] = useState(() => leftAt(run));
  const start = useMutation(api.runs.start);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus({ preventScroll: true });
    scrollTo(0, 0);
    settle(run);
  }, [run]);
  const won = view.status === "escaped";
  useEffect(() => (won ? sound.free() : sound.charge()), [won]);
  /** A real page with next to nothing in the way deserves saying so. */
  const letGo = won && view.real && view.total <= 2;
  const missed = !won && away !== null && away < view.deadline ? view.deadline - away : null;
  const home = `${location.origin}/s/${view.level}`;
  const boast = `I had 60 seconds to cancel ${view.levelName} in Cancel Anytime, a game. ${
    won
      ? `I got out in ${seconds(view.ms!)}.`
      : `I got stuck at step ${view.step + 1} of ${view.total} and was charged $49.99 in pretend money.`
  } ${home}`;
  return (
    <>
      <Sheet tone={won ? "white" : "pink"} copies={won} className="ending">
        <div aria-hidden="true"><span className={`stamp ${won ? "ok" : ""}`}>{won ? (letGo ? "They let you go" : "Cancelled. Really.") : "Charged $49.99"}</span></div>
        <h1 className="title" ref={heading} tabIndex={-1}><span className="sr">{won ? "Cancelled." : "Charged $49.99."} </span>{won ? `You left ${view.levelName}` : missed !== null ? "You walked out. We charged you anyway." : "Thank you for staying"}</h1>
        <p className="lead">
          {won
            ? <>It took {seconds(view.ms!)}. {view.wrong === 0 ? "You didn't put a foot wrong." : `They pulled you back ${view.wrong} ${view.wrong === 1 ? "time" : "times"}.`}</>
            : missed !== null
            ? <>You left with {seconds(missed)} on the clock, at step {view.step + 1} of {view.total}. The charge was booked the moment you started, and closing a tab isn't cancelling.</>
            : <>Time ran out at step {view.step + 1} of {view.total}: {gateName(view.stuckOn).toLowerCase()}. The charge was booked the moment you started.</>}
        </p>
        <dl className="bill">
          <div><dt>Customer</dt><dd>{view.player}</dd></div>
          <div><dt>Steps cleared</dt><dd>{view.step} of {view.total}</dd></div>
          <div><dt>Wrong turns</dt><dd>{view.wrong}</dd></div>
          {!!view.heard?.yeses && <div><dt>Times you said yes to Greg</dt><dd>{view.heard.yeses}</dd></div>}
          {!won && view.endedAt !== null && (
            <div><dt>Booked, due, charged</dt><dd>{[view.bookedAt, view.deadline, view.endedAt].map(clock).join(", ")}</dd></div>
          )}
          <div className="total"><dt>Amount due</dt><dd>{won ? "$0.00" : "$49.99"}</dd></div>
          {account && account.charges > (won ? 0 : 1) && <div><dt>Your account so far</dt><dd>{account.charges} charges, {dollars(account.owedCents)}</dd></div>}
        </dl>
        <div className="row">
          {!after && (
            <button className="btn solid big" onClick={() => start({ level: view.level, again: run, quick: true }).then((id) => go(`/run/${id}`, true), (e) => setError(message(e)))}>
              {won ? "Go again" : "Try to cancel again"}
            </button>
          )}
          <Copy text={boast} label="Copy result" />
          <Link to={`/s/${view.level}`}>See their policy</Link>
          <Link to="/">Front desk</Link>
        </div>
        <p className="muted small">This was a game. No real subscription was cancelled and nobody was charged.</p>
        <Failure>{error}</Failure>
      </Sheet>
      {after}
    </>
  );
}
