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
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Detail } from "@/components/web/admin/risk-panels";
import { errorMessage, formatDate } from "@/components/web/admin/utils";
import { countryName } from "@gouplift/shared/countries";
import { ORGANIZATION_REQUIREMENTS } from "@gouplift/shared/organization-verification";

type Registration = NonNullable<
  FunctionReturnType<typeof api.admin.getOrganizationForReview>
>["registration"];

const HELD_BACK = <span className="text-muted-foreground">Not shown</span>;

/**
 * What a verified organization's public page says about its registration: its
 * type, where it is registered, its registration number and when it was
 * verified. The number and country go up only once a reviewer has compared them
 * with the certificate. Organizations verified before that check existed have
 * them held back until someone does.
 */
export function RegistrationCard({
  organizationId,
  registration,
  canModerate,
}: {
  organizationId: Id<"organizations">;
  registration: Registration;
  /** False on the page of an organization the viewer belongs to. */
  canModerate: boolean;
}) {
  const confirmDetails = useMutation(
    api.organizationRegistration.confirmDetails,
  );
  const [matches, setMatches] = React.useState(false);
  const [working, setWorking] = React.useState(false);
  const shown = registration.shown;
  if (!shown) return null;

  async function handleConfirm() {
    setWorking(true);
    try {
      await confirmDetails({ organizationId });
      toast.success("Registration details are now on the public page.");
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setWorking(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Registration on the public page</CardTitle>
        <CardDescription>
          What donors see to tell this organization is real. Its contact
          details, owners, KRA PIN and documents are never shown.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5 text-sm">
        <dl className="grid gap-3 sm:grid-cols-2">
          <Detail
            label="Type"
            value={
              shown.organizationType
                ? ORGANIZATION_REQUIREMENTS[shown.organizationType].label
                : HELD_BACK
            }
          />
          <Detail
            label="Verified on"
            value={shown.verifiedAt ? formatDate(shown.verifiedAt) : HELD_BACK}
          />
          <Detail
            label="Registered in"
            value={
              shown.registeredCountry
                ? countryName(shown.registeredCountry)
                : HELD_BACK
            }
          />
          <Detail
            label="Registration number"
            value={shown.registrationNumber ?? HELD_BACK}
          />
        </dl>

        {shown.organizationType === null && (
          <p className="text-muted-foreground">
            The type and registration number of an organization of type
            &ldquo;Other&rdquo; are never shown, because its number could be a
            person&apos;s.
          </p>
        )}

        {registration.needsConfirming && (
          <div
            role="region"
            aria-label="Confirm the registration details"
            className="space-y-3 rounded-xl border border-destructive/50 p-4"
          >
            <div className="space-y-1">
              <p className="font-medium">
                The number and country aren&apos;t shown yet
              </p>
              <p className="text-muted-foreground">
                This organization was verified before reviewers compared them
                with the certificate. Open its registration certificate above
                and check:
              </p>
              <dl className="grid gap-3 pt-1 sm:grid-cols-2">
                <Detail
                  label="Registration number on record"
                  value={registration.number}
                />
                <Detail
                  label="Registered in, on record"
                  value={
                    registration.country
                      ? countryName(registration.country)
                      : "Not recorded"
                  }
                />
              </dl>
            </div>
            {canModerate ? (
              <>
                <div className="flex items-start gap-3">
                  <Checkbox
                    id="registration-matches"
                    checked={matches}
                    onCheckedChange={(checked) => setMatches(checked)}
                    className="mt-0.5"
                  />
                  <Label
                    htmlFor="registration-matches"
                    className="font-normal leading-snug"
                  >
                    Both match the certificate, character for character. They go
                    on the public page straight away.
                  </Label>
                </div>
                <Button
                  type="button"
                  size="sm"
                  disabled={!matches || working}
                  onClick={handleConfirm}
                >
                  {working ? "Working…" : "Show on the public page"}
                </Button>
              </>
            ) : (
              <p className="text-muted-foreground">
                You belong to this organization, so someone else on staff
                confirms its registration details.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
