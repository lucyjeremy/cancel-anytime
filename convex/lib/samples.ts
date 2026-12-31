import { readPolicy, type Hoop } from "./policy";

/** Made-up companies. Their policies go through the same reader as a real page. */
const SAMPLES = [
  {
    slug: "flexhaus",
    name: "Flexhaus Gym",
    tagline: "Join in one click. Leave by phone and by post.",
    policy: `You may cancel your membership at any time. To cancel, call our member happiness line between 10:00 and 10:45 on weekdays.
Cancellation requests must also be made in writing.
We require 30 days notice before your cancellation takes effect.
You can freeze your membership instead of cancelling.
You will lose access to your locker and its contents when you cancel.
Your cancellation is not complete until you confirm it.`,
  },
  {
    slug: "morning-crumb",
    name: "The Morning Crumb",
    tagline: "A newspaper that reads you back.",
    policy: `To cancel your subscription, sign in and open Account, then Preferences, then Other.
To finish cancelling, call us and speak to a specialist.
Tell us why you are leaving so we can disagree.
Subscribers who cancel are shown a special offer.
We do not refund part-months when you cancel.
Your cancellation is not complete until you confirm it.`,
  },
  {
    slug: "noodle-crate",
    name: "Noodle Crate",
    tagline: "Eleven noodles a week, forever.",
    policy: `Log in to cancel your crate.
Choose a reason for cancelling from the list.
You must cancel at least 6 days before your next crate ships.
You can pause your subscription instead of cancelling.
Your noodle points are forfeited and your crate history will be deleted when you cancel.`,
  },
] as const;

export type Level = {
  slug: string;
  name: string;
  tagline: string;
  source: "sample" | "url" | "text";
  url?: string;
  hoops: Hoop[];
  policy?: string;
};

export const samples: Level[] = SAMPLES.map(({ policy, ...rest }) => ({
  ...rest,
  policy,
  source: "sample" as const,
  hoops: readPolicy(policy).hoops,
}));

const FIRST = ["Tired", "Brave", "Broke", "Polite", "Stubborn", "Sleepy", "Loyal", "Former", "Restless", "Calm"];
const LAST = ["Otter", "Member", "Pigeon", "Tenant", "Walrus", "Reader", "Badger", "Guest", "Heron", "Noodle"];
export const nickname = (n: number) =>
  `${FIRST[n % 10]} ${LAST[Math.floor(n / 10) % 10]} ${100 + (Math.floor(n / 100) % 900)}`;
