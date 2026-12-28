import { EditFundraiserSkeleton } from "@/components/web/fundraiser/edit-fundraiser-skeleton";

// The edit page is not the fundraiser page, so it must not show that page's
// loading state (the one next door covers every page below it). This is the
// same placeholder the page draws itself while its own data loads.
export default function EditFundraiserLoading() {
  return <EditFundraiserSkeleton />;
}
