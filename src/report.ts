import * as Sentry from "@sentry/react";

/** The address of a run, race or level opens someone's game, so reports only say which kind of page it was. */
export const hideIds = (text: string) => text.replace(/\/(run|race|s)\/[^/?#\s"'\\]+/g, "/$1/:id");
const clean = <T>(part: T): T => JSON.parse(hideIds(JSON.stringify(part)));

/** Off unless the site was built with a key. */
export function startReports() {
  const dsn = import.meta.env.VITE_SENTRY_DSN;
  if (!dsn) return;
  let next: string | undefined;
  const client = Sentry.init({
    dsn,
    release: import.meta.env.VITE_RELEASE || undefined,
    tracesSampleRate: 1,
    // By default the browser kit asks Sentry to note the visitor's IP address, and says which page linked here.
    // We don't need to know who it was, and a short link can lead straight to someone's race.
    dataCollection: { userInfo: false, cookies: false, httpBodies: [], urlQueryParams: false, httpHeaders: { request: { deny: ["referer"] } } },
    integrations: [
      Sentry.browserTracingIntegration({ beforeStartSpan: (span) => ({ ...span, name: hideIds(new URL(next ?? location.href).pathname) }) }),
    ],
    // The metadata is the kit's own. It isn't plain data, and it is taken off before sending.
    beforeSend: ({ sdkProcessingMetadata, ...event }) => ({ ...clean(event), sdkProcessingMetadata }),
    beforeSendSpan: (span) => ({ ...span, name: hideIds(span.name), attributes: clean(span.attributes) }),
  });
  // A page change is announced before the address bar moves, so take the new address from the announcement.
  client?.on("beforeStartNavigationSpan", (_span, to) => { next = to?.url; });
}
