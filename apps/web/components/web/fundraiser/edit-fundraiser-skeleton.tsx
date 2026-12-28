import { Skeleton } from "@/components/ui/skeleton";

/** The page around the edit form: the same width and top gap as the create page. */
export const EDIT_PAGE_CLASS =
  "mx-auto min-h-screen w-full max-w-5xl px-4 pt-24 pb-16 sm:px-6";

// What the edit page draws while its data loads, and what loading.tsx shows
// before the page's code has arrived. It has the shape of the form (a photo,
// then the fields), so nothing jumps when the form replaces it.
export function EditFundraiserSkeleton() {
  return (
    <div
      role="status"
      aria-busy="true"
      className={`${EDIT_PAGE_CLASS} motion-reduce:**:animate-none`}
    >
      <h1 className="sr-only">Loading…</h1>
      <div aria-hidden className="mb-6 space-y-3 sm:mb-8">
        <Skeleton className="h-9 w-64" />
        <Skeleton className="h-5 w-full max-w-sm" />
      </div>
      <div
        aria-hidden
        className="grid sm:rounded-2xl sm:border sm:bg-card sm:shadow-sm lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]"
      >
        <div className="space-y-6 py-2 sm:p-8 lg:p-10">
          <Skeleton className="aspect-video w-full rounded-2xl" />
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-11 w-full" />
          <div className="grid gap-6 sm:grid-cols-2">
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
          <Skeleton className="h-11 w-full" />
          <Skeleton className="h-48 w-full" />
        </div>
        <div className="hidden rounded-r-2xl bg-sidebar lg:block" />
      </div>
    </div>
  );
}
