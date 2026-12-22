import Link from "next/link";

import { buttonVariants } from "@/components/ui/button";
import { HomeSection, SectionHeading } from "@/components/web/home/section";
import { cn } from "@/lib/utils";

// The same sequence as /how-it-works, shortened to four steps.
const STEPS = [
  {
    title: "Tell your story",
    detail:
      "Add a photo, set a goal in Kenyan shillings and say why you are raising money.",
  },
  {
    title: "Share the link",
    detail:
      "Send your fundraiser page on WhatsApp or anywhere else. Supporters don't need an account.",
  },
  {
    title: "Supporters give",
    detail:
      "They pay by M-Pesa, Airtel Money or card, or by PayPal. The total updates as gifts arrive.",
  },
  {
    title: "Get paid",
    detail:
      "Get verified and add a payout account. We review each withdrawal, then send the money.",
  },
];

export function HowItWorks({ feePercent }: { feePercent: number }) {
  return (
    <HomeSection labelledBy="how-title">
      <SectionHeading
        id="how-title"
        title="Raise money in four steps"
        lead="Your fundraiser goes live as soon as you publish it, so you can start collecting while you wait to be verified."
      />

      <ol className="mt-10 grid gap-8 sm:mt-14 sm:grid-cols-2 sm:gap-10 lg:grid-cols-4 lg:gap-8">
        {STEPS.map((step, index) => (
          <li key={step.title} className="relative flex gap-4 sm:block">
            <span
              aria-hidden
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-base font-semibold text-secondary sm:size-12 sm:text-lg"
            >
              {index + 1}
            </span>
            {index < STEPS.length - 1 && (
              <>
                {/* The line down to the next step on a phone... */}
                <span
                  aria-hidden
                  className="absolute -bottom-7 left-5 top-11 w-px -translate-x-1/2 bg-primary/15 sm:hidden"
                />
                {/* ...and across to it from tablet width. */}
                <span
                  aria-hidden
                  className="absolute -right-4 left-16 top-6 hidden h-px bg-primary/15 lg:block"
                />
              </>
            )}
            <div>
              <h3 className="text-lg font-semibold leading-10 tracking-tight sm:mt-5 sm:text-xl sm:leading-normal">
                {step.title}
              </h3>
              <p className="mt-1 text-pretty text-primary/70 sm:mt-2">
                {step.detail}
              </p>
            </div>
          </li>
        ))}
      </ol>

      <div className="mt-10 flex flex-col gap-5 rounded-3xl bg-mint p-5 sm:mt-14 sm:p-8 lg:flex-row lg:items-center lg:justify-between">
        <p className="max-w-2xl text-base font-medium sm:text-lg">
          It&apos;s free to start. GoUplift charges a {feePercent}% platform fee
          on each donation, and nothing else.
        </p>
        <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap">
          <Link
            href="/pricing"
            className={cn(
              buttonVariants({ variant: "outline" }),
              "h-11 rounded-full border-primary/25 bg-white px-6 text-primary hover:bg-white/70 hover:text-primary max-sm:w-full",
            )}
          >
            See pricing
          </Link>
          <Link
            href="/how-it-works"
            className={cn(
              buttonVariants({ variant: "default" }),
              "h-11 rounded-full px-6 max-sm:w-full",
            )}
          >
            Read the full guide
          </Link>
        </div>
      </div>
    </HomeSection>
  );
}
