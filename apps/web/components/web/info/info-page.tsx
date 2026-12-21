import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { StartFundraiserLink } from "@/components/web/home/start-fundraiser-link";
import { JsonLd } from "@/components/web/json-ld";
import { breadcrumbsGraph } from "@/lib/structured-data";
import { cn } from "@/lib/utils";

/**
 * The deep-green band at the top of a text page. It starts under the fixed
 * header, so the top padding includes the header's height.
 */
export function PageBanner({
  title,
  lead,
  className,
}: {
  title: string;
  lead?: string;
  className?: string;
}) {
  return (
    <header className="bg-primary text-primary-foreground">
      <div
        className={cn(
          "mx-auto w-full max-w-3xl px-4 pb-10 pt-24 sm:px-6 sm:pb-14 sm:pt-32",
          className,
        )}
      >
        <h1 className="text-balance text-3xl font-semibold tracking-tight sm:text-5xl">
          {title}
        </h1>
        {lead && (
          <p className="mt-4 text-pretty text-base text-primary-foreground/75 sm:text-lg">
            {lead}
          </p>
        )}
      </div>
    </header>
  );
}

/**
 * The frame shared by the plain information pages (pricing, trust, help...).
 * The layout around it already provides <main>.
 */
export function InfoPage({
  title,
  lead,
  path,
  children,
}: {
  title: string;
  lead: string;
  /**
   * The page's address, from the root ("/pricing"). Given, search engines are
   * told where the page sits in the site (Home > the title). The About page
   * leaves it out: it describes itself in fuller markup of its own.
   */
  path?: string;
  children: React.ReactNode;
}) {
  return (
    <>
      {path && <JsonLd data={breadcrumbsGraph({ name: title, path })} />}
      <PageBanner title={title} lead={lead} />
      <div className="mx-auto w-full max-w-3xl space-y-10 px-4 pb-16 pt-10 sm:space-y-12 sm:px-6 sm:pb-20 sm:pt-12">
        {children}
      </div>
    </>
  );
}

// Used by the sections here and by the legal pages, so a link, a list and a
// bold word look the same wherever someone reads.
export const READING_STYLES =
  "text-base leading-7 text-foreground/80 [&_a]:font-medium [&_a]:text-primary [&_a]:underline [&_a]:decoration-secondary [&_a]:decoration-2 [&_a]:underline-offset-4 hover:[&_a]:decoration-primary [&_li]:pl-1 [&_ol]:list-decimal [&_ol]:space-y-3 [&_ol]:pl-5 [&_strong]:font-semibold [&_strong]:text-foreground [&_ul]:list-disc [&_ul]:space-y-2 [&_ul]:pl-5 [&_li]:marker:text-primary";

export function InfoSection({
  id,
  title,
  children,
}: {
  id?: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section id={id} className="scroll-mt-24 space-y-4 sm:scroll-mt-28">
      <h2 className="text-balance text-xl font-semibold tracking-tight text-primary sm:text-2xl">
        {title}
      </h2>
      <div className={cn("space-y-4", READING_STYLES)}>{children}</div>
    </section>
  );
}

/**
 * Steps that happen in order, with a number on each and a line joining them.
 * Give it <li>s. A bold first word or phrase in a step becomes its heading.
 */
export function InfoSteps({ children }: { children: React.ReactNode }) {
  return (
    <ol
      role="list"
      className={cn(
        "!list-none !space-y-0 !pl-0 [counter-reset:step]",
        // The number: a green disc on the left of every step.
        "[&>li]:relative [&>li]:!pl-12 [&>li]:pb-7 [&>li]:[counter-increment:step] [&>li:last-child]:pb-0",
        "[&>li]:before:absolute [&>li]:before:left-0 [&>li]:before:top-0 [&>li]:before:flex [&>li]:before:size-8 [&>li]:before:items-center [&>li]:before:justify-center [&>li]:before:rounded-full [&>li]:before:bg-primary [&>li]:before:text-sm [&>li]:before:font-semibold [&>li]:before:text-primary-foreground [&>li]:before:content-[counter(step)]",
        // The line down to the next step.
        "[&>li]:after:absolute [&>li]:after:left-4 [&>li]:after:top-9 [&>li]:after:bottom-1 [&>li]:after:w-0.5 [&>li]:after:-translate-x-1/2 [&>li]:after:rounded-full [&>li]:after:bg-primary/25 [&>li]:after:content-[''] [&>li:last-child]:after:hidden",
        "[&>li>strong:first-child]:block [&>li>strong:first-child]:text-base [&>li>strong:first-child]:leading-8",
      )}
    >
      {children}
    </ol>
  );
}

/** A box for one thing among several: a verification level, say. */
export function InfoCard({
  title,
  tag,
  children,
}: {
  title: string;
  /** A short fact shown beside the title, such as a limit. */
  tag?: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2 rounded-2xl border bg-card p-4 sm:p-5">
      <div className="flex flex-col items-start gap-2 sm:flex-row sm:items-center sm:justify-between sm:gap-4">
        <h3 className="text-base font-semibold text-foreground">{title}</h3>
        {tag && (
          <span className="rounded-full bg-mint px-3 py-1 text-sm font-medium text-primary">
            {tag}
          </span>
        )}
      </div>
      <div className="text-foreground/80">{children}</div>
    </div>
  );
}

/**
 * A worked example as a receipt: a label and a figure on each row on a phone,
 * side by side from a tablet up. The last figure is the one that matters.
 */
export function InfoFigures({
  caption,
  figures,
}: {
  caption: string;
  figures: { label: string; value: string }[];
}) {
  return (
    <figure className="overflow-hidden rounded-2xl border">
      <figcaption className="border-b bg-muted/60 px-4 py-3 text-sm font-medium text-foreground/80 sm:px-5">
        {caption}
      </figcaption>
      <dl className="divide-y sm:grid sm:grid-flow-col sm:auto-cols-fr sm:divide-x sm:divide-y-0">
        {figures.map((figure, index) => (
          <div
            key={figure.label}
            className={cn(
              "flex items-baseline justify-between gap-4 px-4 py-3.5 sm:block sm:space-y-1 sm:px-5 sm:py-4",
              index === figures.length - 1 && "bg-mint",
            )}
          >
            <dt className="text-sm text-muted-foreground">{figure.label}</dt>
            <dd
              className={cn(
                "text-lg font-semibold tabular-nums text-foreground",
                index === figures.length - 1 && "text-primary",
              )}
            >
              {figure.value}
            </dd>
          </div>
        ))}
      </dl>
    </figure>
  );
}

export function InfoCta() {
  return (
    <div className="rounded-2xl bg-mint p-5 sm:p-8">
      <h2 className="text-xl font-semibold tracking-tight text-primary">
        Start raising money
      </h2>
      <p className="mt-2 text-foreground/80">
        It costs nothing to start, and supporters don&apos;t need an account to
        give.
      </p>
      <div className="mt-5 flex flex-col gap-2 sm:flex-row">
        <StartFundraiserLink className="max-sm:w-full" />
        <Link
          href="/fundraisers"
          className={cn(
            buttonVariants({ variant: "outline" }),
            "bg-background max-sm:w-full",
          )}
        >
          Browse fundraisers
        </Link>
      </div>
    </div>
  );
}
