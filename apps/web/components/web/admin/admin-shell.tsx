"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useQuery } from "convex/react";
import { ArrowLeft, Menu } from "lucide-react";

import { api } from "@gouplift/backend/api";
import Logo from "@/components/icons/logo";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { getInitials } from "@gouplift/shared/text";
import { cn } from "@/lib/utils";
import { adminNav } from "./admin-nav";

// The sidebar is the logo's deep green with the bright green marking where you
// are, the way the rest of the site uses its two greens.
const NAV_ITEM =
  "flex h-10 items-center gap-3 rounded-xl px-3 text-sm outline-none transition-colors";

function Brand() {
  return (
    <Link
      href="/admin"
      className="flex h-16 items-center gap-2.5 px-5 outline-none focus-visible:ring-2 focus-visible:ring-secondary"
    >
      <Logo size={36} className="size-9 shrink-0" />
      <span className="text-lg font-extrabold tracking-tight">
        <span className="text-primary-foreground">GOUP</span>
        <span className="text-secondary">LIFT</span>
      </span>
      <Badge className="bg-secondary text-primary">Admin</Badge>
    </Link>
  );
}

function SidebarNav({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();

  return (
    <nav aria-label="Admin" className="flex flex-col gap-5 px-3 py-2">
      {adminNav.map((group, index) => (
        <div key={group.label ?? index} className="flex flex-col gap-1">
          {group.label && (
            <p className="px-3 pb-1 text-xs font-medium text-primary-foreground/60">
              {group.label}
            </p>
          )}
          {group.items.map((item) => {
            const Icon = item.icon;
            const active =
              item.href === "/admin"
                ? pathname === "/admin"
                : pathname.startsWith(item.href);

            if (!item.ready) {
              return (
                <div
                  key={item.href}
                  className={cn(NAV_ITEM, "text-primary-foreground/60")}
                >
                  <Icon className="size-4" />
                  <span>{item.title}</span>
                  <Badge
                    variant="outline"
                    className="ml-auto border-primary-foreground/30 text-primary-foreground/70"
                  >
                    Soon
                  </Badge>
                </div>
              );
            }

            return (
              <Link
                key={item.href}
                href={item.href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cn(
                  NAV_ITEM,
                  "focus-visible:ring-2 focus-visible:ring-secondary",
                  active
                    ? "bg-secondary font-semibold text-primary"
                    : "text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground",
                )}
              >
                <Icon className="size-4" />
                {item.title}
              </Link>
            );
          })}
        </div>
      ))}
    </nav>
  );
}

function SidebarFooter() {
  return (
    <div className="border-t border-primary-foreground/10 p-3">
      <Link
        href="/"
        className={cn(
          NAV_ITEM,
          "text-primary-foreground/80 hover:bg-primary-foreground/10 hover:text-primary-foreground focus-visible:ring-2 focus-visible:ring-secondary",
        )}
      >
        <ArrowLeft className="size-4" />
        Back to GoUplift
      </Link>
    </div>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <>
      <Brand />
      <div className="flex-1 overflow-y-auto">
        <SidebarNav onNavigate={onNavigate} />
      </div>
      <SidebarFooter />
    </>
  );
}

function roleLabel(role: string) {
  return role.charAt(0) + role.slice(1).toLowerCase();
}

export function AdminShell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const me = useQuery(api.users.getCurrentUser);

  return (
    <div className="min-h-screen bg-mint/50 lg:grid lg:grid-cols-[16rem_1fr]">
      <aside className="sticky top-0 hidden h-screen flex-col bg-primary text-primary-foreground lg:flex">
        <SidebarContent />
      </aside>

      <div className="flex min-w-0 flex-col">
        <header className="sticky top-0 z-10 flex h-16 items-center gap-3 border-b border-primary/10 bg-background/85 px-4 backdrop-blur md:px-6">
          <Sheet open={open} onOpenChange={setOpen}>
            <SheetTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon"
                  className="lg:hidden"
                  aria-label="Open menu"
                >
                  <Menu />
                </Button>
              }
            />
            <SheetContent
              side="left"
              className="w-72 border-0 bg-primary p-0 text-primary-foreground"
            >
              <SheetHeader className="p-0">
                <SheetTitle className="sr-only">Admin navigation</SheetTitle>
                <SheetDescription className="sr-only">
                  Browse admin sections
                </SheetDescription>
              </SheetHeader>
              <div className="flex h-full flex-col">
                <SidebarContent onNavigate={() => setOpen(false)} />
              </div>
            </SheetContent>
          </Sheet>

          {me && (
            <div className="ml-auto flex min-w-0 items-center gap-2.5 rounded-full border border-primary/10 bg-background py-1 pr-3 pl-1">
              <Avatar className="size-8">
                {me.image && <AvatarImage src={me.image} alt="" />}
                <AvatarFallback className="bg-primary text-xs font-semibold text-secondary">
                  {getInitials(me.name)}
                </AvatarFallback>
              </Avatar>
              <span className="hidden min-w-0 truncate text-sm font-medium text-primary sm:block sm:max-w-48">
                {me.name}
              </span>
              <Badge className="bg-mint text-primary">
                {roleLabel(me.role)}
              </Badge>
            </div>
          )}
        </header>

        <main className="flex-1 p-4 md:p-8">{children}</main>
      </div>
    </div>
  );
}
