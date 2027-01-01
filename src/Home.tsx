import { useEffect, useState, type FormEvent } from "react";
import * as Sentry from "@sentry/react";
import type { FunctionReturnType } from "convex/server";
import { useAction, useMutation, useQuery } from "convex/react";
import { api } from "../convex/_generated/api";
import { lastRun, settle, useAccount } from "./account";
import { Badge } from "./Greg";
import { openMic } from "./mic";
import { Failure, Link, Sheet } from "./parts";
import { dollars, gateName, go, message, playerKey, seconds, useNow, useOffset } from "./util";

export function Home() {
  const samples = useQuery(api.levels.list, {});
  const start = useMutation(api.runs.start);
  useOffset();
  const open = useMutation(api.races.open);
  const voice = useQuery(api.voice.available, {});
  const [choice, setChoice] = useState("flexhaus");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const act = (work: () => Promise<string>) => async () => {
    setBusy(true);
    setError("");
    try {
      go(await work());
    } catch (e) {
      setError(message(e));
      setBusy(false);
    }
  };
  const begin = async () => `/run/${await start({ level: choice, again: lastRun() })}`;

  return (
    <main className="desk home">
      <WhileYouWereOut />
      <Sheet copies className="hero">
        <div className="top">
          <h1 className="wordmark">Cancel<br />Anytime</h1>
          <Doorman />
        </div>
        <p className="lead">
          Joining takes one click. You have 60 seconds to get out. If you don't, the server charges you
          $49.99, even if you close the tab.
        </p>
        <fieldset className="choices">
          <legend>I would like to stop paying</legend>
          {samples?.map((s) => (
            <label key={s.slug} className="choice">
              <input type="radio" name="level" checked={choice === s.slug} onChange={() => setChoice(s.slug)} />
              <span><b>{s.name}</b><small>{s.tagline}</small></span>
            </label>
          )) ?? <p className="muted waiting">Fetching the paperwork…</p>}
        </fieldset>
        <div className="row">
          <button className="btn solid big" onClick={act(begin)} disabled={busy || !samples}>
            {busy ? "Signing you up…" : "Start cancelling"}
          </button>
          <button className="btn big" disabled={busy || !samples} onClick={act(async () => `/race/${await open({ level: choice, key: playerKey() })}`)}>
            Race a friend
          </button>
        </div>
        <div className="row">
          {voice && (
            <button className="textlink" disabled={busy || !samples} onClick={act(async () => { await openMic(); return begin(); })}>
              Start with your voice (uses the microphone)
            </button>
          )}
          <Link to={`/s/${choice}`}>Read the policy first</Link>
        </div>
        <Failure>{error}</Failure>
        <p className="muted small">Pretend money. These three companies are made up. The tactics are real.
          {import.meta.env.VITE_SENTRY_DSN && " If a page breaks, Sentry tells us what broke, not who you are."}</p>
      </Sheet>
      <FileYourOwn />
      <div className="side">
        <RealPages />
        <Ledger />
      </div>
    </main>
  );
}

const DOORMAN = ["Going somewhere?", "You just got here.", "Was it something I said?", "Stay for the tote bag.", "Nobody has ever left."];

/** Greg minds the door. */
function Doorman() {
  const [line, setLine] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setLine((n) => n + 1), 4500);
    return () => clearInterval(id);
  }, []);
  const text = DOORMAN[line % DOORMAN.length];
  const [talking, setTalking] = useState(false);
  useEffect(() => {
    setTalking(true);
    const id = setTimeout(() => setTalking(false), 900);
    return () => clearTimeout(id);
  }, [text]);
  return (
    <div className="doorman" aria-hidden="true">
      <p className="says" key={text}>{text}</p>
      <Badge mood={line % 5 === 2 ? "hurt" : line % 5 === 3 ? "thrilled" : "hopeful"} talking={talking} />
    </div>
  );
}

/** The bill finds you. */
function WhileYouWereOut() {
  const account = useAccount();
  const start = useMutation(api.runs.start);
  const offset = useOffset();
  const now = useNow(offset, !!account?.open);
  const [error, setError] = useState("");
  if (!account) return null;

  if (account.open && offset !== null && account.open.deadline > now) {
    return (
      <Sheet tone="pink" className="away">
        <h2>You're still inside {account.open.levelName}</h2>
        <p className="lead">{Math.ceil((account.open.deadline - now) / 1000)} seconds until it charges you. Reading this page isn't cancelling.</p>
        <div className="row"><Link to={`/run/${account.open.run}`} className="btn solid">Go back in</Link></div>
      </Sheet>
    );
  }

  const charge = account.surprise;
  if (!charge) return null;
  const left = account.left[charge.run];
  return (
    <Sheet tone="pink" className="away">
      <div><span className="stamp">Charged $49.99</span></div>
      <h2>While you were out</h2>
      <p className="lead">
        {left && left < charge.deadline
          ? <>You walked out on {charge.levelName} with {seconds(charge.deadline - left)} to go. It charged you anyway.</>
          : <>{charge.levelName} charged you.</>}{" "}
        {account.charges > 1 && <>You now owe {dollars(account.owedCents)} across {account.charges} subscriptions.</>}
      </p>
      <div className="row">
        <button className="btn solid" onClick={() => start({ level: charge.level, again: charge.run }).then(
          (id) => { settle(charge.run); go(`/run/${id}`); }, (e) => setError(message(e)))}>Try to cancel again</button>
        <button className="btn" onClick={() => account.runs.forEach((r) => r.status === "charged" && settle(r.run))}>Fine, keep it</button>
      </div>
      <Failure>{error}</Failure>
      <p className="small">Pretend money. The charge ran on the server while this page was closed.</p>
    </Sheet>
  );
}

function RealPages() {
  const pages = useQuery(api.levels.featured, {});
  if (!pages?.length) return null;
  return (
    <Sheet className="real">
      <h2>Real ones, playable</h2>
      <p>Each step comes from a sentence on the company's own cancellation page. The jokes are ours.</p>
      <ul>
        {pages.map((page) => (
          <li key={page.slug}>
            <Link to={`/s/${page.slug}`}>{page.name}</Link> {page.hoops === 0 ? "lets you go" : `${page.hoops} ${page.hoops === 1 ? "hoop" : "hoops"}`}
            <q>{page.quote}</q>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function Ledger() {
  const ledger = useQuery(api.office.ledger, {});
  if (!ledger) return null;
  // An empty room is no advert. The ledger opens once enough people have been through.
  if (ledger.started < 25) return null;
  const worst = Math.max(1, ...ledger.gates.map((g) => g.stuck));
  return (
    <Sheet tone="canary" className="ledger">
      <h2>The ledger</h2>
      <p className="figure">{dollars(ledger.chargedCents)}</p>
      <p>
        charged to {ledger.charged} of {ledger.started} {ledger.started === 1 ? "person" : "people"} who tried to leave.{" "}
        <b>{ledger.inside === 0 ? "Nobody is" : ledger.inside === 1 ? "1 person is" : `${ledger.inside} people are`} inside right now.</b>
      </p>
      {ledger.gates.length > 0 && (
        <>
          <h3>Where people get stuck</h3>
          <ul className="bars">
            {ledger.gates.slice(0, 6).map((g) => (
              <li key={g.kind}>
                <span>{gateName(g.kind)}</span>
                <span className="track"><i style={{ width: `${(g.stuck / worst) * 100}%` }} /></span>
                <span className="num">{g.stuck}</span>
              </li>
            ))}
          </ul>
        </>
      )}
      <h3>Latest departures</h3>
      {ledger.recent.length === 0 ? <p>Nobody has got out yet, or been charged. You could be first.</p> : (
        <ul className="recent">
          {ledger.recent.map((r) => (
            <li key={r.id}>
              <b>{r.player}</b>{" "}
              {r.status === "escaped"
                ? <>left {r.level} in {seconds(r.ms)}</>
                : <><em>charged</em> by {r.level}, stuck at {gateName(r.stuckOn).toLowerCase()}</>}
            </li>
          ))}
        </ul>
      )}
    </Sheet>
  );
}

type Found = FunctionReturnType<typeof api.levels.find>;
const isLink = (text: string) => /^https?:\/\//i.test(text) || /^[^\s]+\.[a-z]{2,}(\/|$)/i.test(text);

function FileYourOwn() {
  const find = useAction(api.levels.find);
  const fromUrl = useAction(api.levels.fromUrl);
  const fromText = useMutation(api.levels.fromText);
  const [paste, setPaste] = useState(false);
  const [what, setWhat] = useState("");
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");

  async function work(label: string, job: () => Promise<void>) {
    setBusy(label);
    setError("");
    try {
      await job();
    } catch (err) {
      const reason = message(err);
      setError(reason);
      if (!paste) {
        Sentry.captureMessage("cancellation page not read", { level: "warning", tags: { reason } });
        // The page can't be read, but the player can still paste it.
        if (/paste/i.test(reason)) setPaste(true);
      }
    }
    setBusy("");
  }
  const read = (url: string) => work(`Reading ${new URL(url).hostname}…`, async () => go(`/s/${await fromUrl({ url })}`));

  function submit(e: FormEvent) {
    e.preventDefault();
    if (paste) return void work("Reading…", async () => go(`/s/${await fromText({ name, text })}`));
    const typed = what.trim();
    setFound(null);
    if (isLink(typed)) return void work("Reading the page…", async () => go(`/s/${await fromUrl({ url: typed })}`));
    void work(`Looking for ${typed}'s own page…`, async () => setFound(await find({ name: typed })));
  }

  return (
    <Sheet tone="pink" className="own">
      <h2>What are you really trying to leave?</h2>
      <p>
        Type a company. We find its own cancellation page, look for 14 kinds of hoop, quote the sentence
        behind each one, and build a level from them.
      </p>
      <form onSubmit={submit}>
        {paste ? (
          <>
            <label className="field">What is it?
              <input value={name} onChange={(e) => setName(e.target.value)} maxLength={40} placeholder="My gym" />
            </label>
            <label className="field">Cancellation policy
              <textarea required rows={6} value={text} onChange={(e) => setText(e.target.value)} maxLength={60000}
                placeholder="To cancel, call us between…" />
            </label>
          </>
        ) : (
          <label className="field">Company, or a link to its cancellation page
            <input required value={what} onChange={(e) => { setWhat(e.target.value); setFound(null); }} autoCapitalize="none"
              autoComplete="off" maxLength={2000} placeholder="Adobe" />
          </label>
        )}
        <div className="row">
          <button className="btn solid" disabled={!!busy}>{busy || "Find the hoops"}</button>
          <button type="button" className="textlink" onClick={() => { setPaste(!paste); setError(""); }}>
            {paste ? "Search or use a link instead" : "Paste the text instead"}
          </button>
        </div>
        <Failure>{error}</Failure>
      </form>
      {!paste && found && (
        <div role="status" className="found">
          {found.length === 0
            ? <p>We couldn't find a cancellation page on a site called “{what.trim()}”. Try the name in its web address, or paste a link.</p>
            : <>
                <p>Is this the one?</p>
                <ul>
                  {found.map((page) => (
                    <li key={page.url}>
                      <button className="btn" disabled={!!busy} onClick={() => void read(page.url)}>{page.site}</button> {page.title}
                    </li>
                  ))}
                </ul>
              </>}
        </div>
      )}
    </Sheet>
  );
}
