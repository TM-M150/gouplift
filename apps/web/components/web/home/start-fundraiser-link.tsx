import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/**
 * Everyone goes to the fundraiser form. A visitor without an account fills it
 * in and creates the account at the end, so nothing here needs to know who is
 * looking.
 */
export function StartFundraiserLink({ className }: { className?: string }) {
  return (
    <Link
      href="/fundraiser-form"
      className={cn(buttonVariants({ variant: "default" }), className)}
    >
      Start a Fundraiser
    </Link>
  );
}
