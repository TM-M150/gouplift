"use client";

import * as React from "react";
import Link from "next/link";
import {
  IconCode,
  IconDashboard,
  IconExternalLink,
  IconId,
  IconListDetails,
  IconSettings,
  IconUsers,
} from "@tabler/icons-react";
import { useQuery } from "convex/react";
import { api } from "@gouplift/backend/api";
import { authClient } from "@/lib/auth-client";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { NavMain } from "./nav-main";
import { NavSecondary } from "./nav-secondary";
import { NavUser } from "./nav-user";

interface AppSidebarProps extends React.ComponentProps<typeof Sidebar> {
  slug: string;
  organizationId: string;
  organizationName?: string;
}

export function AppSidebar({
  slug,
  organizationId,
  organizationName,
  ...props
}: AppSidebarProps) {
  const { data: session, isPending } = authClient.useSession();
  const { user: currentUser } = session ?? {};

  const profile = useQuery(api.users.getCurrentUserProfile);

  const navMain = [
    {
      title: "Dashboard",
      url: `/organizations/${slug}/dashboard`,
      icon: IconDashboard,
    },
    {
      title: "Fundraisers",
      icon: IconListDetails,
    },
    {
      title: "Members",
      icon: IconUsers,
    },
    {
      title: "Public profile",
      url: `/organizations/${slug}/settings`,
      icon: IconId,
    },
    {
      title: "Developers",
      url: `/organizations/${slug}/developers`,
      icon: IconCode,
    },
  ];

  const navSecondary = [
    {
      title: "Settings",
      icon: IconSettings,
    },
    {
      title: "View public page",
      url: `/organizations/${slug}`,
      icon: IconExternalLink,
    },
  ];

  const initial =
    (organizationName ?? "").trim().charAt(0).toUpperCase() || "O";

  const { name = "", email = "", image = "" } = currentUser ?? {};
  const avatarUrl = profile?.image || image || "";

  const user = {
    name: name || "",
    email: email || "",
    avatar: avatarUrl,
  };

  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader
        role="region"
        aria-label="Your organization"
        className="p-3 pb-1"
      >
        <SidebarMenu>
          <SidebarMenuItem>
            <SidebarMenuButton
              size="lg"
              render={<Link href={`/organizations/${slug}/dashboard`} />}
              className="h-14 gap-3 rounded-xl px-2 hover:bg-sidebar-accent focus-visible:ring-2 focus-visible:ring-secondary"
            >
              <span
                aria-hidden
                className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-secondary text-lg font-extrabold text-primary"
              >
                {initial}
              </span>
              <span className="grid min-w-0 flex-1 text-left leading-tight">
                <span className="truncate text-sm font-semibold">
                  {organizationName ?? "Organization"}
                </span>
                <span className="truncate text-xs text-sidebar-foreground/70">
                  Organization dashboard
                </span>
              </span>
            </SidebarMenuButton>
          </SidebarMenuItem>
        </SidebarMenu>
      </SidebarHeader>
      <SidebarContent role="navigation" aria-label="Organization dashboard">
        <NavMain
          items={navMain}
          quickCreate={{
            title: "New fundraiser",
            url: `/fundraiser-form?organizationId=${organizationId}`,
          }}
        />
        <NavSecondary items={navSecondary} className="mt-auto" />
      </SidebarContent>
      <SidebarFooter
        role="region"
        aria-label="Your account"
        className="border-t border-sidebar-border p-3"
      >
        {!isPending && <NavUser user={user} />}
      </SidebarFooter>
    </Sidebar>
  );
}
