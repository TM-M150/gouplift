"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useQuery } from "convex/react";

import { api } from "@gouplift/backend/api";
import { authClient } from "@/lib/auth-client";
import { getInitials } from "@gouplift/shared/text";
import { cn } from "@/lib/utils";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button, buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

import { MobileNavigationSection } from "./mobile-navigation-section";
import type { NavigationItem } from "./navigation-data";

// Same places as the account menu on a wide screen.
const accountItems: NavigationItem[] = [
  { title: "Profile", description: "", href: "/profile" },
  { title: "Verification", description: "", href: "/verification" },
  { title: "Payouts", description: "", href: "/payouts" },
];

/** The account links, in the list with the others. Nothing until someone is signed in. */
export function MobileAccountLinks({ onNavigate }: { onNavigate: () => void }) {
  const { data: session } = authClient.useSession();
  // Staff (including those held back, so the notice can tell them why) get a
  // link to the admin area; nobody else does.
  const staffAccess = useQuery(api.admin.getStaffAccess, session ? {} : "skip");
  if (!session) return null;
  const isStaff =
    staffAccess !== undefined && staffAccess.state !== "NOT_STAFF";
  return (
    <MobileNavigationSection
      label="Your account"
      items={
        isStaff
          ? [
              ...accountItems,
              { title: "Admin area", description: "", href: "/admin" },
            ]
          : accountItems
      }
      onNavigate={onNavigate}
    />
  );
}

/** The bottom of the phone menu: sign in, or who is signed in and how to sign out. */
export function MobileAccountFooter({
  onNavigate,
}: {
  onNavigate: () => void;
}) {
  const router = useRouter();
  const { data: session, isPending } = authClient.useSession();
  const profile = useQuery(api.users.getCurrentUserProfile);

  const name = session?.user?.name ?? "";
  const avatarUrl = profile?.image || session?.user?.image || "";

  async function handleSignOut() {
    await authClient.signOut({
      fetchOptions: {
        onSuccess: () => {
          toast.success("Logged out successfully");
          onNavigate();
          router.push("/");
        },
        onError: (ctx) => {
          toast.error(ctx.error.message || "Failed to log out");
        },
      },
    });
  }

  if (isPending) {
    // Same height as what replaces it, so the menu doesn't jump.
    return <Skeleton className="h-26 w-full rounded-2xl" />;
  }

  const startLink = (
    <Link
      href="/fundraiser-form"
      onClick={onNavigate}
      className={cn(buttonVariants({ size: "lg" }), "w-full")}
    >
      Start a Fundraiser
    </Link>
  );

  if (!session) {
    return (
      <div className="grid gap-2">
        {startLink}
        <Link
          href="/sign-in"
          onClick={onNavigate}
          className={cn(
            buttonVariants({ variant: "outline", size: "lg" }),
            "w-full",
          )}
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="grid gap-3">
      {startLink}
      <div className="flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2.5">
          <Avatar className="size-9 border">
            {avatarUrl && <AvatarImage src={avatarUrl} alt="" />}
            <AvatarFallback className="bg-mint text-primary text-xs font-semibold">
              {getInitials(name)}
            </AvatarFallback>
          </Avatar>
          <span className="truncate text-sm font-medium">{name}</span>
        </div>
        <Button variant="outline" onClick={handleSignOut}>
          Sign out
        </Button>
      </div>
    </div>
  );
}
