import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

// Shown the moment a fundraiser is opened, while the page's data is fetched.
// It has the page's shape (photo, title, then the donate card beside it on a
// wide screen or under the title on a phone), so the page doesn't jump when it
// replaces this.
export default function FundraiserLoading() {
  return (
    <div
      data-loading="fundraiser"
      role="status"
      aria-busy="true"
      className="mx-auto min-h-screen w-full max-w-5xl px-4 pt-18 pb-16 motion-reduce:**:animate-none sm:pt-24"
    >
      {/* A heading the screen reader's page announcement can read while the real
          title is still on its way. */}
      <h1 className="sr-only">Loading fundraiser…</h1>
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-3">
        <section aria-hidden className="space-y-6 lg:col-span-2">
          <Skeleton className="-mx-4 aspect-video rounded-none sm:mx-0 sm:rounded-xl" />

          <div className="space-y-3">
            <Skeleton className="h-5 w-20 rounded-full" />
            {/* Two lines: most titles run to two on a phone. */}
            <div className="space-y-1.5">
              <Skeleton className="h-9 w-full sm:h-10" />
              <Skeleton className="h-9 w-2/3 sm:h-10" />
            </div>
            <Skeleton className="h-5 w-3/5" />
            <Skeleton className="h-4 w-2/5" />

            {/* Where the totals and Donate are on a phone. */}
            <Card className="py-6 lg:hidden">
              <CardContent className="space-y-4">
                <Skeleton className="h-8 w-40" />
                <Skeleton className="h-2 w-full rounded-full" />
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-11 w-full rounded-xl" />
              </CardContent>
            </Card>
          </div>

          <div className="space-y-2.5">
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-11/12" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
            <Skeleton className="h-4 w-2/3" />
          </div>
        </section>

        <section aria-hidden className="hidden lg:col-span-1 lg:block">
          <Card className="py-6">
            <CardContent className="space-y-4">
              <Skeleton className="h-8 w-40" />
              <Skeleton className="h-2 w-full rounded-full" />
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-12 w-full rounded-xl" />
              <div className="space-y-3 border-t pt-4">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-5/6" />
                <Skeleton className="h-4 w-2/3" />
              </div>
            </CardContent>
          </Card>
        </section>
      </div>
    </div>
  );
}
