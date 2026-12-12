"use client";

import * as React from "react";
import { useMutation } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { toast } from "sonner";
import { api } from "@gouplift/backend/api";
import type { Id } from "@gouplift/backend/dataModel";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { DecisionDialog } from "@/components/web/admin/decision-dialog";
import {
  errorMessage,
  formatDate,
  formatDateTime,
  safeHttpUrl,
} from "@/components/web/admin/utils";
import {
  listProfileFields,
  MIN_CLEAR_REASON_LENGTH,
  PROFILE_FIELD_LABELS,
  PROFILE_FIELDS,
  type ProfileField,
} from "@gouplift/shared/organization-profile-fields";

type PublicPage = NonNullable<
  FunctionReturnType<typeof api.admin.getOrganizationForReview>
>["publicPage"];

/**
 * What an organization shows donors (logo, banner, description, website), what
 * has changed on it since staff last looked, and the two things staff can do:
 * say the changes are fine, or take something off the page with a reason the
 * owner reads.
 */
export function PublicPageCard({
  organizationId,
  organizationName,
  description,
  website,
  page,
}: {
  organizationId: Id<"organizations">;
  organizationName: string;
  description: string | null;
  /** As stored, so that something that isn't a web address can still be cleared. */
  website: string | null;
  page: PublicPage;
}) {
  const markChecked = useMutation(api.admin.markOrganizationProfileChecked);
  const clearProfile = useMutation(api.admin.clearOrganizationProfile);
  const [checking, setChecking] = React.useState(false);
  const [clearOpen, setClearOpen] = React.useState(false);
  const [picked, setPicked] = React.useState<ReadonlySet<ProfileField>>(
    new Set(),
  );

  const present: Record<ProfileField, boolean> = {
    logo: page.logoUrl !== null,
    banner: page.bannerUrl !== null,
    description: description !== null,
    website: website !== null,
  };
  const clearable = PROFILE_FIELDS.filter((field) => present[field]);
  const link = safeHttpUrl(page.websiteLink);

  async function handleMarkChecked() {
    setChecking(true);
    try {
      await markChecked({ organizationId, seenUpdatedAt: page.updatedAt });
      toast.success("Marked as checked.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setChecking(false);
    }
  }

  function handleClearOpenChange(open: boolean) {
    setClearOpen(open);
    if (!open) setPicked(new Set());
  }

  function togglePicked(field: ProfileField, checked: boolean) {
    setPicked((previous) => {
      const next = new Set(previous);
      if (checked) next.add(field);
      else next.delete(field);
      return next;
    });
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Public page</CardTitle>
        <CardDescription>
          What donors see. The owner and admins can change the logo, banner,
          description and website at any time.
        </CardDescription>
      </CardHeader>

      <CardContent className="space-y-5 text-sm">
        {page.needsLookAt !== null && (
          <div
            role="region"
            aria-label="Changes to look at"
            className="space-y-3 rounded-xl border border-destructive/50 p-4"
          >
            <div className="space-y-1">
              <p className="font-medium">
                Changed since {formatDate(page.needsLookAt)}, and not checked
                yet
              </p>
              {page.changes.length === 0 ? (
                <p className="text-muted-foreground">
                  The history below has the details.
                </p>
              ) : (
                <ul className="space-y-1">
                  {page.changes.map((change) => (
                    <li
                      key={change._id}
                      className="text-muted-foreground [overflow-wrap:anywhere]"
                    >
                      {change.note ?? "Page updated"}
                      <span className="text-xs">
                        {" "}
                        — {change.actorName ?? "Someone"},{" "}
                        {formatDateTime(change.createdAt)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {page.canModerate && (
              <Button
                type="button"
                size="sm"
                disabled={checking}
                onClick={handleMarkChecked}
              >
                {checking ? "Working…" : "Mark as checked"}
              </Button>
            )}
          </div>
        )}

        {page.notice && (
          <p className="text-muted-foreground">
            <span className="font-medium text-foreground">
              You cleared the {listProfileFields(page.notice.fields)} on{" "}
              {formatDate(page.notice.at)}.
            </span>{" "}
            The owner sees: &ldquo;{page.notice.reason}&rdquo; until they
            dismiss it or save a change.
          </p>
        )}

        <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-[7rem_1fr]">
          <dt className="text-muted-foreground">Logo</dt>
          <dd>
            {page.logoUrl ? (
              // Plain <img>: a short-lived storage URL, not something to optimise.
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={page.logoUrl}
                alt={`${organizationName} logo`}
                className="size-16 rounded-lg border bg-white object-contain p-1"
              />
            ) : (
              <span className="text-muted-foreground">None</span>
            )}
          </dd>

          <dt className="text-muted-foreground">Banner</dt>
          <dd>
            {page.bannerUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={page.bannerUrl}
                alt={`${organizationName} banner`}
                className="h-28 w-full max-w-lg rounded-lg border object-cover"
              />
            ) : (
              <span className="text-muted-foreground">None</span>
            )}
          </dd>

          <dt className="text-muted-foreground">Description</dt>
          <dd className="whitespace-pre-line">
            {description ?? <span className="text-muted-foreground">None</span>}
          </dd>

          <dt className="text-muted-foreground">Website</dt>
          <dd className="break-all">
            {link ? (
              <a
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="underline underline-offset-4"
              >
                {link}
              </a>
            ) : website ? (
              <span>
                {website}{" "}
                <span className="text-muted-foreground">
                  (not a web address, so it isn&apos;t linked)
                </span>
              </span>
            ) : (
              <span className="text-muted-foreground">None</span>
            )}
          </dd>
        </dl>
      </CardContent>

      <CardFooter className="flex-col items-start gap-2">
        {page.canModerate ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={clearable.length === 0}
            onClick={() => setClearOpen(true)}
          >
            Clear something
          </Button>
        ) : (
          <p className="text-muted-foreground">
            You belong to this organization, so someone else on staff checks its
            page.
          </p>
        )}
      </CardFooter>

      <DecisionDialog
        open={clearOpen}
        onOpenChange={handleClearOpenChange}
        title="Clear part of the public page?"
        description="It comes off the public page straight away, and the owner sees your reason. They can add something new. Say only what they need to fix. Never mention suspicion, checks or compliance concerns."
        confirmLabel="Clear it"
        destructive
        confirmDisabled={picked.size === 0}
        noteLabel="Reason for the owner"
        notePlaceholder="e.g. The website goes to a different organization."
        minNoteLength={MIN_CLEAR_REASON_LENGTH}
        onConfirm={async (reason) => {
          const fields = PROFILE_FIELDS.filter((field) => picked.has(field));
          if (fields.length === 0) throw new Error("Choose what to clear.");
          await clearProfile({ organizationId, fields, reason });
          toast.success(`Cleared the ${listProfileFields(fields)}.`);
        }}
      >
        <fieldset className="space-y-2">
          <legend className="mb-2 text-sm font-medium">What to clear</legend>
          {clearable.map((field) => {
            const id = `clear-${organizationId}-${field}`;
            return (
              <div key={field} className="flex items-center gap-3">
                <Checkbox
                  id={id}
                  checked={picked.has(field)}
                  onCheckedChange={(checked) => togglePicked(field, checked)}
                />
                <Label htmlFor={id} className="font-normal">
                  {PROFILE_FIELD_LABELS[field]}
                </Label>
              </div>
            );
          })}
        </fieldset>
      </DecisionDialog>
    </Card>
  );
}
