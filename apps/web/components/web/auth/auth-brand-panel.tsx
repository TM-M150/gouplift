import Link from "next/link";
import { IconCheck } from "@tabler/icons-react";
import Logo from "@/components/icons/logo";
import { ContourLines } from "@/components/web/auth/contour-lines";
import { SITE_NAME } from "@gouplift/shared/site";
import { cn } from "@/lib/utils";

// What a person gets, in the words the rest of the site uses. Keep these to
// things GoUplift really does.
const PROMISES = [
  "Donations in Kenyan shillings by M-Pesa, Airtel Money or card",
  "Donations in US dollars through PayPal",
  "One link to share on WhatsApp, Facebook and X",
];

/**
 * The deep-green side of the sign-in pages: the logo, a line about what
 * GoUplift is for, and the contour lines. It is only shown on wide screens;
 * phones get a slim green bar instead (see the layout).
 */
export function AuthBrandPanel({ className }: { className?: string }) {
  return (
    <aside
      className={cn(
        "relative isolate flex-col justify-between overflow-hidden bg-sidebar p-12 text-sidebar-foreground xl:p-16",
        className,
      )}
    >
      <ContourLines className="absolute inset-0 -z-10 size-full text-sidebar-primary" />

      <Link
        href="/"
        aria-label={`${SITE_NAME} home`}
        className="flex w-fit items-center gap-3 rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-sidebar-ring/60"
      >
        <Logo size={44} />
        <span className="text-xl font-semibold tracking-tight">
          {SITE_NAME}
        </span>
      </Link>

      <div className="max-w-md">
        <h2 className="text-balance text-4xl font-semibold tracking-tight xl:text-5xl">
          Start a fundraiser. Share one link.
        </h2>
        <p className="mt-5 text-pretty text-lg text-sidebar-foreground/75">
          Tell your story, and let the people who care about you give to it.
        </p>

        <ul className="mt-10 divide-y divide-sidebar-border border-y border-sidebar-border">
          {PROMISES.map((promise) => (
            <li key={promise} className="flex items-center gap-3 py-3.5">
              <IconCheck
                className="size-4 shrink-0 text-sidebar-primary"
                aria-hidden
              />
              <span className="text-sm">{promise}</span>
            </li>
          ))}
        </ul>
      </div>
    </aside>
  );
}
