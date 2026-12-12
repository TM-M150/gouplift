"use client";

import * as React from "react";
import { useMutation } from "convex/react";
import { Info } from "lucide-react";
import { toast } from "sonner";
import { api } from "@gouplift/backend/api";
import type { Id } from "@gouplift/backend/dataModel";
import { Button } from "@/components/ui/button";
import { formatDate, errorMessage } from "@/components/web/admin/utils";
import {
  listProfileFields,
  type ProfileField,
} from "@gouplift/shared/organization-profile-fields";
import { cn } from "@/lib/utils";

export type ProfileNoticeData = {
  at: number;
  fields: ProfileField[];
  reason: string;
};

/**
 * What GoUplift took off an organization's public page and why, for the people
 * who can put it right. It stays until they dismiss it or save a change.
 * `children` sit beside "Dismiss" (an "Edit profile" link, say).
 */
export function ProfileNotice({
  organizationId,
  notice,
  className,
  children,
}: {
  organizationId: Id<"organizations">;
  notice: ProfileNoticeData;
  className?: string;
  children?: React.ReactNode;
}) {
  const dismiss = useMutation(api.organizationProfile.dismissProfileNotice);
  const [working, setWorking] = React.useState(false);

  async function handleDismiss() {
    setWorking(true);
    try {
      await dismiss({ organizationId });
    } catch (error) {
      toast.error(errorMessage(error));
      setWorking(false);
    }
  }

  return (
    <div
      role="region"
      aria-label="Removed from your public page"
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-muted/50 p-4 sm:flex-row sm:items-center sm:justify-between",
        className,
      )}
    >
      <div className="flex items-start gap-3">
        <Info
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <div className="space-y-1">
          <p className="text-sm font-medium">
            We removed your {listProfileFields(notice.fields)} from your public
            page
          </p>
          <p className="text-sm text-muted-foreground">
            {formatDate(notice.at)}. Reason: {notice.reason}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button
          type="button"
          variant="outline"
          size="lg"
          disabled={working}
          onClick={handleDismiss}
        >
          Dismiss
        </Button>
        {children}
      </div>
    </div>
  );
}
