import type { HoopKind } from "./policy";

/**
 * Cancellation pages picked by hand for the home page, and which hoop to quote
 * there. Visitors can't add to this list. A page shows up once
 * `npm run read-featured` has read it.
 */
export const FEATURED: { url: string; show: HoopKind }[] = [
  { url: "https://helpx.adobe.com/manage-account/using/cancel-subscription.html", show: "survey" },
  { url: "https://ee.co.uk/help/profile/leaving-ee/leaving-ee-what-you-need-to-know", show: "dataLoss" },
  { url: "https://help-centre.talktalk.co.uk/Manage_account/Leave_TalkTalk/Cancel_your_TalkTalk_service", show: "fee" },
  { url: "https://help.netflix.com/en/node/407", show: "confirm" },
  { url: "https://support.spotify.com/us/article/cancel-premium/", show: "dataLoss" },
];
