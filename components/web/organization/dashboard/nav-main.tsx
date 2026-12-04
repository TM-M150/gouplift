"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconPlus } from "@tabler/icons-react";
import {
  SidebarGroup,
  SidebarGroupContent,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { NavItem, type NavEntry } from "./nav-item";

export function NavMain({
  items,
  quickCreate,
}: {
  items: NavEntry[];
  quickCreate?: { title: string; url: string };
}) {
  const pathname = usePathname();

  return (
    <>
      {quickCreate && (
        <SidebarGroup className="pb-0">
          <SidebarGroupContent>
            <SidebarMenu>
              <SidebarMenuItem>
                <SidebarMenuButton
                  render={<Link href={quickCreate.url} />}
                  className="h-10 gap-3 rounded-xl bg-secondary px-3 font-semibold text-primary hover:bg-secondary/90 hover:text-primary focus-visible:ring-2 focus-visible:ring-white active:bg-secondary/90 active:text-primary"
                >
                  <IconPlus className="stroke-[2.5]" />
                  <span>{quickCreate.title}</span>
                </SidebarMenuButton>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarGroupContent>
        </SidebarGroup>
      )}
      <SidebarGroup>
        <SidebarGroupLabel className="text-sidebar-foreground/70">
          Manage
        </SidebarGroupLabel>
        <SidebarGroupContent>
          <SidebarMenu>
            {items.map((item) => (
              <NavItem
                key={item.title}
                item={item}
                active={item.url === pathname}
              />
            ))}
          </SidebarMenu>
        </SidebarGroupContent>
      </SidebarGroup>
    </>
  );
}
