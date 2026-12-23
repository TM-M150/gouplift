import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import Logo from "@/components/icons/logo";
import { AuthBrandPanel } from "@/components/web/auth/auth-brand-panel";
import { ContourLines } from "@/components/web/auth/contour-lines";
import { SITE_NAME } from "@gouplift/shared/site";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

// Shared by every page in this group (sign in, sign up, forgot and reset
// password, email and phone confirmation). Wide screens get the green brand
// panel beside the form; phones get a slim green bar above it.
export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-svh bg-background lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <AuthBrandPanel className="hidden lg:sticky lg:top-0 lg:flex lg:h-svh" />

      <div className="flex min-w-0 flex-col">
        <header className="relative isolate flex items-center justify-between overflow-hidden bg-sidebar px-4 py-3 text-sidebar-foreground sm:px-6 lg:justify-end lg:bg-transparent lg:px-10 lg:py-6 lg:text-foreground">
          <ContourLines className="absolute inset-0 -z-10 size-full text-sidebar-primary opacity-60 lg:hidden" />
          <Link
            href="/"
            aria-label={`${SITE_NAME} home`}
            className="flex items-center gap-2.5 pointer-coarse:min-h-11 lg:hidden"
          >
            <Logo size={36} />
            <span className="text-lg font-semibold tracking-tight">
              {SITE_NAME}
            </span>
          </Link>
          <Link
            href="/"
            className={cn(
              buttonVariants({ variant: "ghost" }),
              "gap-2 text-sidebar-foreground/80 hover:bg-sidebar-accent hover:text-sidebar-foreground lg:text-muted-foreground lg:hover:bg-muted lg:hover:text-foreground",
            )}
          >
            <ArrowLeft className="size-4" aria-hidden />
            Home
          </Link>
        </header>

        <main className="flex flex-1 flex-col items-center justify-start px-4 py-8 sm:px-6 sm:py-12 lg:justify-center lg:px-10">
          <div className="w-full max-w-md">{children}</div>
        </main>
      </div>
    </div>
  );
}
