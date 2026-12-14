"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import {
  IconCheck,
  IconCircleCheck,
  IconClock,
  IconUserCheck,
} from "@tabler/icons-react";
import { api } from "@gouplift/backend/api";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { formatDate } from "@/components/web/admin/utils";
import { AuthNotice } from "@/components/web/auth/auth-form-parts";
import { FormShell } from "@/components/web/form-shell";
import { formatKes } from "@/components/web/kyc/format";
import { Tier1Form, Tier2Form } from "@/components/web/kyc/kyc-forms";
import {
  GuidanceDisclosure,
  KycGuidance,
  LevelLadder,
  STEP_TITLE_CLASS,
  type GuidanceKind,
} from "@/components/web/kyc/kyc-parts";
import { cn } from "@/lib/utils";
import { tierPayoutLimitKes } from "@gouplift/shared/kyc";
import { signInHref, signUpHref } from "@gouplift/shared/safe-redirect";

const VERIFICATION_PATH = "/verification";

/** The questions side of the page, beside the green panel. */
function Column({ children }: { children: ReactNode }) {
  return <div className="min-w-0 space-y-8 p-6 sm:p-8 lg:p-10">{children}</div>;
}

function VerificationSkeleton() {
  return (
    <FormShell>
      <Column>
        <div className="grid gap-3 sm:grid-cols-2">
          <Skeleton className="h-28 w-full rounded-2xl" />
          <Skeleton className="h-28 w-full rounded-2xl" />
        </div>
        <Skeleton className="h-1.5 w-full rounded-full" />
        <Skeleton className="h-7 w-3/4" />
        <div className="space-y-3">
          <Skeleton className="h-11 w-full rounded-2xl" />
          <Skeleton className="h-11 w-full rounded-2xl" />
          <Skeleton className="h-11 w-full rounded-2xl" />
        </div>
      </Column>
    </FormShell>
  );
}

/** What happens after the form is sent, with the step it is at now. */
function PendingReview({
  requestedTier,
  submittedAt,
}: {
  requestedTier: number;
  submittedAt: number;
}) {
  return (
    <section aria-labelledby="kyc-pending-title" className="space-y-5">
      <div className="space-y-2">
        <h2 id="kyc-pending-title" className={STEP_TITLE_CLASS}>
          We&apos;re checking your documents
        </h2>
        <p className="text-sm text-pretty text-muted-foreground">
          You sent your Level {requestedTier} details on{" "}
          {formatDate(submittedAt)}. This page updates as soon as someone has
          reviewed them.
        </p>
      </div>
      <ol className="space-y-4 text-sm">
        <li className="flex items-center gap-3">
          <span className="grid size-6 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground">
            <IconCheck className="size-3.5" stroke={3} aria-hidden />
          </span>
          <span>
            You sent your details and documents
            <span className="sr-only"> (done)</span>
          </span>
        </li>
        <li className="flex items-center gap-3" aria-current="step">
          <span className="grid size-6 shrink-0 place-items-center rounded-full border border-primary text-primary ring-2 ring-primary/20">
            <IconClock className="size-3.5" aria-hidden />
          </span>
          <span className="font-medium">
            A member of our team checks them
            <span className="sr-only"> (happening now)</span>
          </span>
        </li>
        <li className="flex items-center gap-3 text-muted-foreground">
          <span className="grid size-6 shrink-0 place-items-center rounded-full border border-dashed">
            <IconUserCheck className="size-3.5" aria-hidden />
          </span>
          <span>You see the result here</span>
        </li>
      </ol>
    </section>
  );
}

export function VerificationCenter() {
  const kyc = useQuery(api.kyc.getMyKyc);

  if (kyc === undefined) return <VerificationSkeleton />;

  if (kyc === null) {
    return (
      <FormShell preview={<KycGuidance kind="level1" />}>
        <Column>
          <div className="space-y-2">
            <h2 className={STEP_TITLE_CLASS}>Sign in to verify</h2>
            <p className="text-sm text-pretty text-muted-foreground">
              Sign in to verify your identity and receive payouts. New to
              GoUplift? Create an account first.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Link
              href={signInHref(VERIFICATION_PATH)}
              className={cn(buttonVariants({ size: "lg" }), "h-11 px-6")}
            >
              Sign in
            </Link>
            <Link
              href={signUpHref(VERIFICATION_PATH)}
              className={cn(
                buttonVariants({ variant: "outline", size: "lg" }),
                "h-11 px-6",
              )}
            >
              Create an account
            </Link>
          </div>
          <GuidanceDisclosure kind="level1" />
        </Column>
      </FormShell>
    );
  }

  const panel: GuidanceKind = kyc.pending
    ? "progress"
    : kyc.nextTier === 1
      ? "level1"
      : kyc.nextTier === 2
        ? "level2"
        : "progress";

  return (
    <FormShell preview={<KycGuidance kind={panel} />}>
      <Column>
        <div className="space-y-4">
          <LevelLadder
            tier={kyc.tier}
            pendingTier={kyc.pending?.requestedTier ?? null}
          />
          <p className="text-sm text-muted-foreground">
            {kyc.tier === 0
              ? "Nothing can be paid out to you yet."
              : kyc.payoutLimitKes === null
                ? "Your payouts are reviewed individually by our compliance team."
                : `We can pay out up to ${formatKes(kyc.payoutLimitKes)} to you in total.`}
          </p>
          {kyc.identity && (
            <p className="text-sm text-muted-foreground">
              Verified as{" "}
              <span className="font-medium text-foreground">
                {kyc.identity.legalName}
              </span>
              . ID {kyc.identity.idNumberMasked}
              {kyc.identity.phoneNumber && ` · ${kyc.identity.phoneNumber}`}
            </p>
          )}
        </div>

        <div className="border-t pt-8">
          {kyc.pending ? (
            <PendingReview
              requestedTier={kyc.pending.requestedTier}
              submittedAt={kyc.pending.submittedAt}
            />
          ) : (
            <div className="space-y-6">
              {kyc.rejection && (
                <AuthNotice
                  tone="error"
                  title={`Your last Level ${kyc.rejection.requestedTier} application wasn't approved.`}
                >
                  {kyc.rejection.reason
                    ? `${kyc.rejection.reason} You can send it again below.`
                    : "You can send it again below."}
                </AuthNotice>
              )}

              {kyc.tier >= 1 && (
                <AuthNotice tone="info">
                  Next, choose where your money is paid on the{" "}
                  <Link
                    href="/payouts"
                    className="rounded-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    payouts page
                  </Link>
                  .
                </AuthNotice>
              )}

              {kyc.nextTier !== null && <GuidanceDisclosure kind={panel} />}

              {kyc.nextTier === 1 && <Tier1Form />}
              {kyc.nextTier === 2 && (
                <Tier2Form legalName={kyc.identity?.legalName ?? null} />
              )}
              {kyc.nextTier === null && (
                <section className="flex gap-3">
                  <IconCircleCheck
                    className="mt-0.5 size-6 shrink-0 text-primary"
                    aria-hidden
                  />
                  <div className="space-y-2">
                    <h2 className={STEP_TITLE_CLASS}>
                      You&apos;re fully verified
                    </h2>
                    <p className="text-sm text-pretty text-muted-foreground">
                      Payouts above {formatKes(tierPayoutLimitKes(2))} need
                      extra checks and approval from our compliance team.
                    </p>
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      </Column>
    </FormShell>
  );
}
