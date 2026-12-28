"use client";

import type { ReactNode } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useQuery } from "convex/react";
import { api } from "@gouplift/backend/api";
import type { Id } from "@gouplift/backend/dataModel";
import { buttonVariants } from "@/components/ui/button";
import { EditFundraiserForm } from "@/components/web/fundraiser/edit-fundraiser-form";
import {
  EDIT_PAGE_CLASS,
  EditFundraiserSkeleton,
} from "@/components/web/fundraiser/edit-fundraiser-skeleton";
import { ExtendEndDate } from "@/components/web/fundraiser/extend-end-date";

const LOCKED_STATUSES = new Set([
  "COMPLETED",
  "CANCELLED",
  "REJECTED",
  "EXPIRED",
]);

/** A page that only says why the form isn't here, with a way back. */
function EditNotice({
  title,
  children,
  backHref,
  backLabel,
}: {
  title: string;
  children?: ReactNode;
  backHref: string;
  backLabel: string;
}) {
  return (
    <div className={`${EDIT_PAGE_CLASS} text-center`}>
      <h1 className="text-2xl font-semibold tracking-tight text-balance">
        {title}
      </h1>
      {children && (
        <p className="mt-2 text-pretty text-muted-foreground">{children}</p>
      )}
      <Link
        href={backHref}
        className={`${buttonVariants({ variant: "outline", size: "lg" })} mt-6`}
      >
        {backLabel}
      </Link>
    </div>
  );
}

export default function EditFundraiserPage() {
  const { id } = useParams<{ id: string }>();

  const currentUser = useQuery(api.users.getCurrentUser);
  const fundraiser = useQuery(api.fundraiser.getFundraiserById, {
    fundraiserId: id as Id<"fundraisers">,
  });

  if (currentUser === undefined || fundraiser === undefined) {
    return <EditFundraiserSkeleton />;
  }

  if (fundraiser === null) {
    return (
      <EditNotice
        title="Fundraiser not found"
        backHref="/fundraisers"
        backLabel="Browse fundraisers"
      />
    );
  }

  const isOwner = !!currentUser && currentUser._id === fundraiser.creatorId;

  if (!isOwner) {
    return (
      <EditNotice
        title="You don't have access to this page"
        backHref={`/fundraiser/${fundraiser._id}`}
        backLabel="Back to the fundraiser"
      />
    );
  }

  if (LOCKED_STATUSES.has(fundraiser.status)) {
    return (
      <EditNotice
        title="This fundraiser can no longer be edited"
        backHref={`/fundraiser/${fundraiser._id}`}
        backLabel="Back to the fundraiser"
      >
        Its status is {fundraiser.status.toLowerCase()}.
      </EditNotice>
    );
  }

  return (
    <div className={EDIT_PAGE_CLASS}>
      <div className="mb-6 space-y-2 sm:mb-8">
        <h1 className="text-3xl font-semibold tracking-tight text-balance">
          Edit your fundraiser
        </h1>
        <p className="text-base text-pretty text-muted-foreground">
          Changes show on your fundraiser as soon as you save.
        </p>
      </div>
      <ExtendEndDate
        fundraiserId={fundraiser._id}
        status={fundraiser.status}
        endDate={fundraiser.endDate}
      />
      <EditFundraiserForm fundraiser={fundraiser} />
    </div>
  );
}
