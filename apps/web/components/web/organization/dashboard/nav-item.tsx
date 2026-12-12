"use client";

import Link from "next/link";
import { type Icon } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { SidebarMenuButton, SidebarMenuItem } from "@/components/ui/sidebar";

export interface NavEntry {
  title: string;
  icon: Icon;
  /** Leave out for a page that isn't built yet: it shows as "Soon". */
  url?: string;
}

// The sidebar is the logo's deep green with the bright green marking where you
// are, the same as the staff admin.
const LINK =
  "h-10 gap-3 rounded-xl px-3 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground focus-visible:ring-2 focus-visible:ring-secondary data-active:bg-secondary data-active:font-semibold data-active:text-primary data-active:hover:bg-secondary data-active:hover:text-primary data-active:active:bg-secondary data-active:active:text-primary";

export function NavItem({ item, active }: { item: NavEntry; active: boolean }) {
  const Icon = item.icon;

  if (!item.url) {
    return (
      <SidebarMenuItem>
        <div className="flex h-10 items-center gap-3 rounded-xl px-3 text-sm text-sidebar-foreground/60">
          <Icon className="size-4 shrink-0" aria-hidden />
          <span>{item.title}</span>
          <Badge
            variant="outline"
            className="ml-auto border-sidebar-foreground/30 text-sidebar-foreground/70"
          >
            Soon
          </Badge>
        </div>
      </SidebarMenuItem>
    );
  }

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        render={<Link href={item.url} />}
        isActive={active}
        aria-current={active ? "page" : undefined}
        className={LINK}
      >
        <Icon />
        <span>{item.title}</span>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}
