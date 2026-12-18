import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

function CardSkeleton() {
  return (
    <li className="space-y-3">
      <Skeleton className="aspect-video w-full rounded-xl" />
      <div className="space-y-2 px-1">
        <Skeleton className="h-6 w-3/4" />
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-2 w-full rounded-full" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </li>
  );
}

// Shown the moment an organization page is opened, while its data is fetched:
// the deep green band with a logo, name and three figures, then a card and a
// row of fundraisers, as the page has them.
export default function OrganizationLoading() {
  return (
    <div
      data-loading="organization"
      role="status"
      aria-busy="true"
      className="min-h-screen w-full bg-mint motion-reduce:**:animate-none"
    >
      <h1 className="sr-only">Loading organization…</h1>

      <header
        aria-hidden
        className="bg-primary px-4 pb-10 pt-28 sm:px-6 sm:pb-14 sm:pt-32"
      >
        <div className="mx-auto max-w-6xl">
          <div className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
            <div className="flex min-w-0 flex-1 flex-col gap-4 sm:flex-row sm:items-center sm:gap-6">
              <Skeleton className="size-20 shrink-0 rounded-2xl bg-white/15 sm:size-28 sm:rounded-3xl" />
              <div className="min-w-0 flex-1 space-y-3">
                <Skeleton className="h-9 w-3/4 bg-white/15 sm:h-12 sm:w-1/2" />
                <Skeleton className="h-7 w-48 rounded-full bg-white/15" />
              </div>
            </div>
            {/* Where the share buttons are. */}
            <Skeleton className="h-10 w-full rounded-full bg-white/15 lg:w-56" />
          </div>
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Skeleton className="col-span-2 h-24 rounded-2xl bg-white/15 sm:col-span-1" />
            <Skeleton className="h-24 rounded-2xl bg-white/15" />
            <Skeleton className="h-24 rounded-2xl bg-white/15" />
          </div>
        </div>
      </header>

      <div aria-hidden className="px-4 py-8 sm:px-6 sm:py-12">
        <div className="mx-auto max-w-6xl space-y-10">
          <Card className="ring-primary/10">
            <CardContent className="space-y-3 pt-2">
              <Skeleton className="h-6 w-56" />
              <Skeleton className="h-4 w-full max-w-3xl" />
              <Skeleton className="h-4 w-11/12 max-w-3xl" />
              <Skeleton className="h-4 w-2/3 max-w-3xl" />
            </CardContent>
          </Card>

          <section className="space-y-6">
            <Skeleton className="h-8 w-64" />
            <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              <CardSkeleton />
              <CardSkeleton />
              <CardSkeleton />
            </ul>
          </section>
        </div>
      </div>
    </div>
  );
}
