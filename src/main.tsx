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

const dsn = import.meta.env.VITE_SENTRY_DSN;
if (dsn) {
  Sentry.init({
    dsn,
    tracesSampleRate: 1,
    integrations: [
      Sentry.browserTracingIntegration({
        // Group /run/abc and /run/xyz, and keep run ids out of the reports.
        beforeStartSpan: (span) => ({ ...span, name: location.pathname.replace(/^\/(run|race|s)\/.+/, "/$1/:id") }),
      }),
    ],
  });
}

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
