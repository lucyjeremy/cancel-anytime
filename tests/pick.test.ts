import { describe, expect, test } from "vitest";
import { ownSite, pick, siteName } from "../convex/lib/pick";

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
      cancel("https://myadobe.com/cancel"), cancel("https://helpx.adobe.com/cancel-subscription.html"),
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
  test("takes an old http address, and pages that call it something else", () => {
    expect(urls("Sky", cancel("http://help.sky.com/articles/cancel-your-subscription"))).toEqual(["https://help.sky.com/articles/cancel-your-subscription"]);
    expect(urls("Shopify", cancel("https://help.shopify.com/en/deactivate-store", "Deactivating your store"))).toHaveLength(1);
    const managing = { url: "https://instacart.com/help/1", title: "Manage your Instacart+ membership" };
    expect(pick("Instacart", [managing])).toEqual([]);
    expect(pick("Instacart", [{ ...managing, description: "How to cancel Instacart+" }])).toHaveLength(1);
  });
  test("skips articles, sign-in screens and test copies", () => {
    expect(urls("nytimes",
      cancel("https://nytimes.com/2023/07/07/your-money/cancelling-subscriptions-ftc.html"), cancel("https://nytimes.com/membership/cancel", "PF - Auth0 Hosted Page"),
      cancel("https://stg1-britain.nytimes.com/cancel"), cancel("https://nytimes.com/blogs/ask/how-to-cancel"))).toEqual([]);
  });
  test("knows a few sites that aren't called what people call them", () => {
    expect(urls("The New York Times", cancel("https://help.nytimes.com/cancel"), cancel("https://e.newyorktimes.com/pub/cc?" + "x".repeat(80)))).toEqual(["https://help.nytimes.com/cancel"]);
    expect(urls("Amazon Prime", cancel("https://www.amazon.com/gp/help/cancel-prime"), cancel("https://amazonprime.info/cancel"))).toHaveLength(1);
  });
  test("knows where to look a second time", () => {
    expect(ownSite("Sky", [cancel("https://undo.com/sky"), cancel("https://helpforum.sky.com/t5/1")])).toBe("sky.com");
    expect(ownSite("EE", [cancel("https://help.ee.co.uk/x")])).toBe("ee.co.uk");
    expect(ownSite("Planet Fitness", [cancel("https://undo.com/pf"), cancel("nonsense")])).toBe("planetfitness.com");
  });
  test("offers three at most, best first, and survives rubbish", () => {
    const list = [cancel("https://a.com/help", "Cancel your plan"), cancel("https://a.com/cancel-plan", "Cancel your plan"), cancel("https://a.com/%E0%A4%A/cancel"), cancel("nonsense"),
      cancel("https://a.com/cancel-1"), cancel("https://a.com/cancel-2"), cancel("https://a.com/cancel-2#top")];
    const found = urls("a.", ...list);
    expect(found).toEqual([]);
    expect(pick("aa", list.map((r) => ({ ...r, url: r.url.replace("//a.", "//aa.") })))).toHaveLength(3);
  });
});
