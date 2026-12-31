/**
 * Chooses which search results are a company's own cancellation page. By rule:
 * the site must be named exactly what the player typed, so a reseller, a
 * how-to blog or a look-alike domain never gets quoted as the company.
 */
export type Result = { url: string; title?: string; description?: string };
export type Found = { url: string; site: string; title: string };

export const plain = (text: string) =>
  text.toLowerCase().normalize("NFKD").replace(/\+/g, "plus").replace(/&/g, "and").replace(/[^a-z0-9]/g, "");
/** Second-level parts that belong to the ending, as in example.co.uk. */
const SHARED = new Set(["co", "com", "org", "net", "ac", "gov", "or", "ne", "gen", "ltd", "plc"]);

/** "helpx.adobe.com" is adobe, "help-centre.talktalk.co.uk" is talktalk. */
export function siteName(host: string): string {
  const parts = host.toLowerCase().split(".");
  parts.pop();
  if (parts.length > 1 && SHARED.has(parts.at(-1)!)) parts.pop();
  return parts.at(-1) ?? "";
}

/** Companies whose site isn't called what people call them. */
const SITES: Record<string, string> = {
  newyorktimes: "nytimes", wallstreetjournal: "wsj", financialtimes: "ft", amazonprime: "amazon", primevideo: "amazon", kindleunlimited: "amazon",
  youtube: "google", youtubepremium: "google", googleone: "google", applemusic: "apple", appletv: "apple", icloud: "apple",
  microsoft365: "microsoft", office365: "microsoft", xboxgamepass: "xbox", gamepass: "xbox", playstationplus: "playstation", psplus: "playstation",
  disney: "disneyplus", hbo: "hbomax", peacock: "peacocktv", comcast: "xfinity", peloton: "onepeloton", sirius: "siriusxm", chatgpt: "openai", creativecloud: "adobe", photoshop: "adobe",
};
function siteFor(name: string): string {
  const wanted = plain(name.replace(/^the\s+/i, ""));
  return SITES[wanted] ?? wanted;
}

const LEAVING = /cancel|unsubscrib|terminat|deactivat|(delete|deleting|end|close|leave|stop)[a-z-]* (your |my |the )?(account|membership|subscription|plan|contract|service)|account deletion|leaving/i;
/** Weaker: these pages often hold the way out, but only count when they also speak of cancelling. */
const MANAGING = /manag(e|ing) (your |my |an? )?([\w+]+ )?(membership|subscription|plan)/i;
/** The company's site but not its instructions: forum threads, articles, sign-in screens, test copies and tracking links. */
const OTHER_HOST = /^[^.]*(community|forum|answers|discuss)[^.]*\.|^(stg|stage|staging|dev|test|uat|qa)\d*[-.]/;
const OTHER_PATH = /\b(community|forums?|questions|blogs?|news)\b|^ (19|20)\d\d \d\d? /;
const SIGN_IN = /auth0|^(log|sign) ?in\b/i;

/** The company's own address: one from the results if there is one, else the likeliest guess. */
export function ownSite(name: string, results: Result[]): string {
  const wanted = siteFor(name);
  for (const { url } of results) {
    const host = /^https?:\/\/([^/?#]+)/.exec(url)?.[1] ?? "";
    if (plain(siteName(host)) === wanted) return host.slice(host.lastIndexOf(`${siteName(host)}.`));
  }
  return `${wanted}.com`;
}

export function pick(name: string, results: Result[]): Found[] {
  const wanted = siteFor(name);
  if (wanted.length < 2) return [];
  const names = new Set(SITES[plain(name.replace(/^the\s+/i, ""))] ? [wanted] : [wanted, plain(name)]);
  const found: (Found & { score: number })[] = [];
  for (const { url: href, title = "", description = "" } of results) {
    let url: URL;
    try {
      url = new URL(href);
    } catch {
      continue;
    }
    const path = url.pathname.replace(/[-_/]+/g, " ");
    // Search engines still list some pages under their old http address.
    if (url.protocol === "http:") url.protocol = "https:";
    if (url.protocol !== "https:" || !names.has(plain(siteName(url.hostname)))) continue;
    const score = (LEAVING.test(title) ? 4 : MANAGING.test(title) ? 2 : 0) + (LEAVING.test(path) ? 3 : 0) + (LEAVING.test(description) ? 1 : 0) -
      (url.search.length > 60 || OTHER_HOST.test(url.hostname) || OTHER_PATH.test(path) || SIGN_IN.test(title) ? 8 : 0);
    if (score < 3) continue;
    url.hash = "";
    if (found.some((f) => f.url === url.href)) continue;
    found.push({ url: url.href, site: url.hostname.replace(/^www\./, ""), title: title.slice(0, 90) || url.hostname, score });
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 3).map(({ score: _score, ...rest }) => rest);
}

/** Whether a page's title or address says it is about leaving, rather than managing a plan. */
export const saysCancel = ({ url, title }: Found) => LEAVING.test(title) || LEAVING.test(url.replace(/[-_/]+/g, " "));
