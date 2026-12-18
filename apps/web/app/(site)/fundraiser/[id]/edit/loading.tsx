import { Skeleton } from "@/components/ui/skeleton";

// The edit page is not the fundraiser page, so it must not show that page's
// loading state (the one next door covers every page below it). This is the
// same placeholder the page draws itself while its own data loads.
export default function EditFundraiserLoading() {
  return (
    <div
      role="status"
      aria-busy="true"
      className="min-h-screen max-w-3xl mx-auto w-full pt-24 px-4 pb-16 motion-reduce:**:animate-none"
    >
      <h1 className="sr-only">Loading…</h1>
      <Skeleton aria-hidden className="mb-6 h-8 w-64" />
      <Skeleton aria-hidden className="h-96 w-full" />
    </div>
  );
}
