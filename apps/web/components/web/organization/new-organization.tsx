"use client";

import Link from "next/link";
import { IconBuilding, IconChevronRight } from "@tabler/icons-react";
import { useQuery } from "convex/react";
import { api } from "@gouplift/backend/api";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { FormShell } from "@/components/web/form-shell";
import {
  GuidanceDisclosure,
  KycGuidance,
  STEP_TITLE_CLASS,
} from "@/components/web/kyc/kyc-parts";
import { OrganizationForm } from "@/components/web/organization/organization-form";
import { VerificationBadge } from "@/components/web/organization/verification-badge";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import { signInHref, signUpHref } from "@gouplift/shared/safe-redirect";

const NEW_ORGANIZATION_PATH = "/organizations/new";

// On a phone the form has no card around it, like the edit form's.
const FLAT_ON_PHONE =
  "max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none";

function NewOrganizationSkeleton() {
  return (
    <FormShell className={FLAT_ON_PHONE}>
      <div
        role="status"
        className="flex min-w-0 flex-col gap-6 py-2 sm:p-8 lg:p-10"
      >
        <span className="sr-only">Loading…</span>
        <Skeleton className="h-1.5 w-full rounded-full" />
        <Skeleton className="h-8 w-2/3" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
        <Skeleton className="h-11 w-full" />
      </div>
    </FormShell>
  );
}

/** The organizations this person already belongs to, each one tap from its dashboard. */
function YourOrganizations() {
  const organizations = useQuery(api.organizations.getMyOrganizations);
  if (!organizations || organizations.length === 0) return null;

  return (
    <section aria-labelledby="your-organizations" className="mb-8 space-y-3">
      <div className="space-y-1">
        <h2 id="your-organizations" className="text-lg font-semibold">
          Your organizations
        </h2>
        <p className="text-sm text-muted-foreground">
          Open one&apos;s dashboard, or create another below.
        </p>
      </div>
      <ul className="grid gap-3 sm:grid-cols-2">
        {organizations.map((org) => (
          <li key={org._id}>
            <Link
              href={`/organizations/${org.slug}/dashboard`}
              className="flex min-h-14 items-center gap-3 rounded-2xl border bg-card p-3 transition-colors hover:bg-muted/60 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
            >
              <span
                aria-hidden
                className="grid size-10 shrink-0 place-items-center rounded-xl bg-mint text-primary"
              >
                <IconBuilding className="size-5" />
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium">{org.name}</span>
                <span className="block text-xs text-muted-foreground capitalize">
                  {org.role.toLowerCase()}
                </span>
              </span>
              <VerificationBadge status={org.verificationStatus} />
              <IconChevronRight
                className="size-4 shrink-0 text-muted-foreground"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function NewOrganization() {
  const { data: session, isPending } = authClient.useSession();

  if (isPending) return <NewOrganizationSkeleton />;

  // Everything below needs an account: the organization belongs to it.
  if (!session) {
    return (
      <FormShell preview={<KycGuidance kind="organization" />}>
        <div className="min-w-0 space-y-8 p-6 sm:p-8 lg:p-10">
          <div className="space-y-2">
            <h2 className={STEP_TITLE_CLASS}>
              Sign in to create an organization
            </h2>
            <p className="text-sm text-pretty text-muted-foreground">
              The organization belongs to your account, and you manage it from
              there. New to GoUplift? Create an account first.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href={signInHref(NEW_ORGANIZATION_PATH)}
              className={cn(buttonVariants({ size: "lg" }), "h-11 px-6")}
            >
              Sign in
            </Link>
            <Link
              href={signUpHref(NEW_ORGANIZATION_PATH)}
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "h-11 px-6",
              )}
            >
              Create an account
            </Link>
          </div>
          <GuidanceDisclosure kind="organization" />
        </div>
      </FormShell>
    );
  }

  return (
    <>
      <YourOrganizations />
      <OrganizationForm />
    </>
  );
}
