/**
 * Chooses which search results are a company's own cancellation page. By rule:
 * the site must be named exactly what the player typed, so a reseller, a
 * how-to blog or a look-alike domain never gets quoted as the company.
 */
export type Result = { url: string; title?: string; description?: string };
export type Found = { url: string; site: string; title: string };

const plain = (text: string) =>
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

const LEAVING = /cancel|unsubscrib|terminat|(end|close|leave|stop)[a-z-]* (your |my |the )?(account|membership|subscription|plan|contract|service)|leaving/i;

export function pick(name: string, results: Result[]): Found[] {
  const wanted = plain(name.replace(/^the\s+/i, ""));
  if (wanted.length < 2) return [];
  const names = new Set([wanted, plain(name)]);
  const found: (Found & { score: number })[] = [];
  for (const { url: href, title = "", description = "" } of results) {
    let url: URL;
    try {
      url = new URL(href);
    } catch {
      continue;
    }
    const path = url.pathname.replace(/[-_/]+/g, " ");
    if (url.protocol !== "https:" || !names.has(plain(siteName(url.hostname)))) continue;
    const score = (LEAVING.test(title) ? 4 : 0) + (LEAVING.test(path) ? 3 : 0) + (LEAVING.test(description) ? 1 : 0) -
      // Forum threads are the company's site but not its words.
      (/^[^.]*(community|forum|answers|discuss)[^.]*\./.test(url.hostname) || /\b(community|forums?|questions)\b/.test(path) ? 6 : 0);
    if (score < 3) continue;
    url.hash = "";
    if (found.some((f) => f.url === url.href)) continue;
    found.push({ url: url.href, site: url.hostname.replace(/^www\./, ""), title: title.slice(0, 90) || url.hostname, score });
  }
  return found.sort((a, b) => b.score - a.score).slice(0, 3).map(({ score: _score, ...rest }) => rest);
}
