"use client";

import React, { useEffect } from "react";
import Link from "next/link";
import { Heart, Info, Lightbulb, Menu, X } from "lucide-react";

import Logo from "../../icons/logo";
import { Button, buttonVariants } from "../../ui/button";
import { NavigationMenu, NavigationMenuList } from "../../ui/navigation-menu";
import { cn } from "@/lib/utils";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "../../ui/sheet";

import { NavigationSection } from "./navigation-section";
import { MobileNavigationSection } from "./mobile-navigation-section";
import { MobileAccountFooter, MobileAccountLinks } from "./mobile-account";
import { ActionButtons } from "./action-buttons";
import { useIsStaff } from "./use-is-staff";
import { fundraise, donate, about } from "./navigation-data";

export function Navbar({ children }: { children?: React.ReactNode }) {
  const [menuState, setMenuState] = React.useState(false);
  const isStaff = useIsStaff();

  useEffect(() => {
    const mediaQuery = window.matchMedia("(min-width: 1024px)");

    const handleResize = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setMenuState(false);
      }
    };

    mediaQuery.addEventListener("change", handleResize);

    return () => {
      mediaQuery.removeEventListener("change", handleResize);
    };
  }, []);

  return (
    <header>
      <div className="bg-background fixed top-0 z-20 w-full border-b">
        <div className="mx-auto max-w-7xl px-4 sm:px-6">
          <div className="relative flex flex-wrap items-center justify-between py-3 lg:py-4">
            <div className="flex w-full items-center justify-between lg:w-auto">
              <Link
                href="/"
                aria-label="GoUplift home"
                className="flex items-center gap-2 pointer-coarse:min-h-11"
              >
                <Logo size={40} className="h-10 w-10 shrink-0" />

                <span className="hidden text-4xl font-extrabold tracking-tight sm:inline">
                  <span className="text-primary">GOUP</span>
                  <span className="text-secondary-ink">LIFT</span>
                </span>
              </Link>

              {/* On a phone the main action stays in the bar, next to the menu:
                  for staff that is the admin area. */}
              <Sheet open={menuState} onOpenChange={setMenuState}>
                <div className="flex items-center gap-1 lg:hidden">
                  <Link
                    href={isStaff ? "/admin" : "/fundraiser-form"}
                    className={cn(
                      buttonVariants({ size: "sm" }),
                      "font-medium",
                    )}
                  >
                    {isStaff ? "Admin" : "Start a Fundraiser"}
                  </Link>
                  <SheetTrigger
                    render={
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={menuState ? "Close Menu" : "Open Menu"}
                        className="relative z-20 cursor-pointer"
                      >
                        {menuState ? (
                          <X className="m-auto size-6" />
                        ) : (
                          <Menu className="m-auto size-6" />
                        )}
                      </Button>
                    }
                  />
                </div>
                {/* Full width on a phone. The data-side class is there to beat the
                    sheet's own three-quarters width. */}
                <SheetContent
                  side="right"
                  showCloseButton={false}
                  className="p-0 data-[side=right]:w-full sm:data-[side=right]:max-w-sm"
                >
                  <SheetHeader className="flex-row items-center justify-between border-b px-4 py-3">
                    <SheetTitle className="sr-only">Site navigation</SheetTitle>
                    <SheetDescription className="sr-only">
                      Browse donate, fundraise, and about links
                    </SheetDescription>
                    <Link
                      href="/"
                      aria-label="GoUplift home"
                      onClick={() => setMenuState(false)}
                      className="flex items-center pointer-coarse:min-h-11"
                    >
                      <Logo size={40} className="h-10 w-10" />
                    </Link>
                    <SheetClose
                      render={
                        <Button
                          variant="secondary"
                          size="icon"
                          aria-label="Close Menu"
                        />
                      }
                    >
                      <X className="size-5" />
                    </SheetClose>
                  </SheetHeader>
                  <nav
                    aria-label="Site"
                    className="flex-1 divide-y overflow-y-auto px-3"
                  >
                    <MobileNavigationSection
                      label="Donate"
                      items={donate}
                      onNavigate={() => setMenuState(false)}
                    />
                    <MobileNavigationSection
                      label="Fundraise"
                      items={fundraise}
                      onNavigate={() => setMenuState(false)}
                    />
                    <MobileNavigationSection
                      label="About us"
                      items={about}
                      onNavigate={() => setMenuState(false)}
                    />
                    <MobileAccountLinks
                      onNavigate={() => setMenuState(false)}
                    />
                  </nav>
                  <SheetFooter className="border-t bg-mint/60 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
                    <MobileAccountFooter
                      onNavigate={() => setMenuState(false)}
                    />
                  </SheetFooter>
                </SheetContent>
              </Sheet>
            </div>

            {/* Desktop Navigation Menu */}
            <div className="absolute inset-0 m-auto size-fit max-lg:hidden">
              <NavigationMenu align="center" aria-label="Main">
                <NavigationMenuList>
                  <NavigationSection
                    triggerLabel="Donate"
                    headerTitle="Discover causes to support"
                    headerIcon={Heart}
                    items={donate}
                    columns={1}
                  />

                  <NavigationSection
                    triggerLabel="Fundraise"
                    headerTitle="Start fundraising"
                    headerIcon={Lightbulb}
                    items={fundraise}
                    columns={2}
                  />

                  <NavigationSection
                    triggerLabel="About Us"
                    headerTitle="Learn about GoUplift"
                    headerIcon={Info}
                    items={about}
                    columns={1}
                  />
                </NavigationMenuList>
              </NavigationMenu>
            </div>
            <div className="hidden lg:flex items-center gap-2">
              <ActionButtons />
            </div>
          </div>
        </div>
        {/* Anything that belongs directly under the bar, and moves with it. */}
        {children}
      </div>
    </header>
  );
}
