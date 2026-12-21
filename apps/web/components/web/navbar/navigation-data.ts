export interface NavigationItem {
  title: string;
  description: string;
  href: string;
}

// Only pages that exist. A link to a page we haven't built yet doesn't go
// here: add it once the page is live.
export const donate: NavigationItem[] = [
  {
    title: "Browse fundraisers",
    description: "Find causes that matter to you",
    href: "/fundraisers",
  },
  {
    title: "Browse organizations",
    description: "Find the groups and nonprofits behind the causes",
    href: "/organizations",
  },
];

export const fundraise: NavigationItem[] = [
  {
    title: "Start a fundraiser",
    description: "Tell your story, set a goal and share it",
    href: "/fundraiser-form",
  },
  {
    title: "How it works",
    description: "From your first draft to money in your account",
    href: "/how-it-works",
  },
  {
    title: "Payout accounts",
    description: "Where your money is sent and how it is checked",
    href: "/withdrawals",
  },
  {
    title: "Pricing and fees",
    description: "What GoUplift charges, and when",
    href: "/pricing",
  },
];

export const about: NavigationItem[] = [
  {
    title: "About GoUplift",
    description: "What GoUplift is and who it is for",
    href: "/about",
  },
  {
    title: "Trust and verification",
    description: "How we check everyone who receives money",
    href: "/trust",
  },
  {
    title: "Help Center",
    description: "Answers to common questions",
    href: "/help",
  },
];
