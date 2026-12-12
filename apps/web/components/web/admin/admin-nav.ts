import {
  Activity,
  Building2,
  Heart,
  Landmark,
  LayoutDashboard,
  MessageSquare,
  Quote,
  ShieldCheck,
  Undo2,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";

export interface AdminNavItem {
  title: string;
  href: string;
  icon: LucideIcon;
  ready: boolean; // flip to true as each page gets built
}

/** Overview stands alone; the other sections sit under a short heading. */
export interface AdminNavGroup {
  label?: string;
  items: AdminNavItem[];
}

export const adminNav: AdminNavGroup[] = [
  {
    items: [
      { title: "Overview", href: "/admin", icon: LayoutDashboard, ready: true },
    ],
  },
  {
    label: "Review",
    items: [
      {
        title: "Organizations",
        href: "/admin/organizations",
        icon: Building2,
        ready: true,
      },
      {
        title: "Verification",
        href: "/admin/verification",
        icon: ShieldCheck,
        ready: true,
      },
      {
        title: "Payout accounts",
        href: "/admin/payout-accounts",
        icon: Landmark,
        ready: true,
      },
      {
        title: "Fundraisers",
        href: "/admin/fundraisers",
        icon: Heart,
        ready: true,
      },
      {
        title: "Testimonials",
        href: "/admin/testimonials",
        icon: Quote,
        ready: true,
      },
      {
        title: "Comments",
        href: "/admin/comments",
        icon: MessageSquare,
        ready: true,
      },
    ],
  },
  {
    label: "Money",
    items: [
      { title: "Payouts", href: "/admin/payouts", icon: Wallet, ready: true },
      { title: "Refunds", href: "/admin/refunds", icon: Undo2, ready: true },
    ],
  },
  {
    label: "Platform",
    items: [
      {
        title: "System alerts",
        href: "/admin/alerts",
        icon: Activity,
        ready: true,
      },
      { title: "Users", href: "/admin/users", icon: Users, ready: false },
    ],
  },
];
