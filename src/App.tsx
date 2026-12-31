import { Home } from "./Home";
import { LevelPage } from "./Level";
import { RunPage } from "./Run";
import { RacePage } from "./Race";
import { Link, Sheet } from "./parts";
import { usePath } from "./util";

export function App() {
  const [, page, id] = usePath().split("/");
  if (!page) return <Home />;
  if (page === "s" && id) return <LevelPage slug={id} key={id} />;
  if (page === "run" && id) return <RunPage run={id} key={id} />;
  if (page === "race" && id) return <RacePage code={id} key={id} />;
  return <Missing />;
}

export const Missing = () => (
  <main className="desk narrow">
    <Sheet>
      <h1 className="title">No such form</h1>
      <p className="lead">This link doesn't lead anywhere. For once, that's not on purpose.</p>
      <Link to="/" className="btn solid">Back to the front desk</Link>
    </Sheet>
  </main>
);
