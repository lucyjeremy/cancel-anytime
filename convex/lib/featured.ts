import type { HoopKind } from "./policy";

/**
 * Cancellation pages picked by hand for the home page, and which hoop to quote
 * there. Visitors can't add to this list. A page shows up once
 * `npm run read-featured` has read it.
 *
 * Each page was also read by eye. `wrong` lists what the rules report there but
 * the page doesn't say, and those findings are left out.
 */
export const FEATURED: { url: string; show: HoopKind; wrong?: HoopKind[] }[] = [
  { url: "https://helpx.adobe.com/manage-account/using/cancel-subscription.html", show: "survey" },
  { url: "https://ee.co.uk/help/profile/leaving-ee/leaving-ee-what-you-need-to-know", show: "dataLoss",
    // Phoning is one of three ways to get a switching code, and logging in is only for several numbers.
    wrong: ["phone", "login"] },
  { url: "https://help-centre.talktalk.co.uk/Manage_account/Leave_TalkTalk/Cancel_your_TalkTalk_service", show: "fee",
    // A menu entry, not a step.
    wrong: ["login"] },
  { url: "https://help.netflix.com/en/node/407", show: "confirm" },
  { url: "https://support.spotify.com/us/article/cancel-premium/", show: "dataLoss" },
];
