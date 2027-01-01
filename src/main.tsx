import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import * as Sentry from "@sentry/react";
import { ConvexProvider, ConvexReactClient } from "convex/react";
import "@fontsource-variable/archivo/wdth.css";
import "@fontsource/courier-prime/400.css";
import "@fontsource/courier-prime/700.css";
import "./style.css";
import { App } from "./App";
import { Sheet } from "./parts";
import { startReports } from "./report";

startReports();
const convex = new ConvexReactClient(import.meta.env.VITE_CONVEX_URL ?? "http://127.0.0.1:3210");

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <Sentry.ErrorBoundary
      fallback={
        <main className="desk narrow">
          <Sheet>
            <h1 className="title">This one isn't part of the game</h1>
            <p className="lead">Something broke on our side. Reload the page to carry on.</p>
            <button className="btn solid" onClick={() => location.reload()}>Reload</button>
          </Sheet>
        </main>
      }
    >
      <ConvexProvider client={convex}>
        <App />
      </ConvexProvider>
    </Sentry.ErrorBoundary>
  </StrictMode>,
);
