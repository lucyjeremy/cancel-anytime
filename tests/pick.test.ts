import { describe, expect, test } from "vitest";
import { pick, siteName } from "../convex/lib/pick";

test.each([
  ["helpx.adobe.com", "adobe"], ["www.netflix.com", "netflix"], ["help-centre.talktalk.co.uk", "talktalk"],
  ["ee.co.uk", "ee"], ["adobe.com.evil.net", "evil"], ["localhost", ""],
])("%s belongs to %s", (host, name) => expect(siteName(host)).toBe(name));

describe("picking a company's own page", () => {
  const cancel = (url: string, title = "How to cancel your subscription") => ({ url, title });
  const urls = (name: string, ...results: { url: string; title: string }[]) => pick(name, results).map((f) => f.url);

  test("takes the company, not blogs, resellers or look-alikes", () => {
    expect(urls("Adobe",
      cancel("https://howtocancel.com/adobe"), cancel("https://adobe-support.com/cancel"), cancel("https://adobe.com.evil.net/cancel"),
      cancel("https://myadobe.com/cancel"), cancel("http://adobe.com/cancel"), cancel("https://helpx.adobe.com/cancel-subscription.html"),
    )).toEqual(["https://helpx.adobe.com/cancel-subscription.html"]);
  });
  test("matches names as people type them", () => {
    expect(urls("planet fitness", cancel("https://www.planetfitness.com/cancel"))).toHaveLength(1);
    expect(urls("Disney+", cancel("https://help.disneyplus.com/cancel"))).toHaveLength(1);
    expect(urls("The Economist", cancel("https://www.economist.com/cancel"))).toHaveLength(1);
  });
  test("skips pages about something else, and forum threads", () => {
    expect(urls("Adobe", cancel("https://www.adobe.com/products", "Our products"), cancel("https://community.adobe.com/questions/cancel"))).toEqual([]);
    expect(urls("Sky", cancel("https://helpforum.sky.com/t5/Cancel-Sky/m-p/1"))).toEqual([]);
  });
  test("offers three at most, best first, and survives rubbish", () => {
    const list = [cancel("https://a.com/help", "Cancel your plan"), cancel("https://a.com/cancel-plan", "Cancel your plan"), cancel("https://a.com/%E0%A4%A/cancel"), cancel("nonsense"),
      cancel("https://a.com/cancel-1"), cancel("https://a.com/cancel-2"), cancel("https://a.com/cancel-2#top")];
    const found = urls("a.", ...list);
    expect(found).toEqual([]);
    expect(pick("aa", list.map((r) => ({ ...r, url: r.url.replace("//a.", "//aa.") })))).toHaveLength(3);
  });
});
