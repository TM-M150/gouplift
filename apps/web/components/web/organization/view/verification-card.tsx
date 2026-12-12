import { BadgeCheck } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { CardHeading } from "@/components/web/profile/card-heading";
import { countryName } from "@gouplift/shared/countries";
import { cn } from "@/lib/utils";
import {
  ORGANIZATION_REQUIREMENTS,
  type OrganizationType,
} from "@gouplift/shared/organization-verification";

export interface PublicRegistration {
  organizationType: OrganizationType | null;
  registrationNumber: string | null;
  registeredCountry: string | null;
  verifiedAt: number | null;
}

// Nairobi time, so the date is the same whoever's server renders it.
const DATE = new Intl.DateTimeFormat("en-KE", {
  dateStyle: "long",
  timeZone: "Africa/Nairobi",
});

/**
 * How a donor can tell the organization is real: what kind of body it is, where
 * it is registered, the number it is registered under and when GoUplift checked
 * it. The number is the one on its certificate, so anyone can look it up with
 * the registry that issued it. Only what the page was given is shown; an
 * organization without a confirmed number shows its type and date alone.
 */
export function VerificationCard({
  registration,
}: {
  registration: PublicRegistration;
}) {
  const {
    organizationType,
    registrationNumber,
    registeredCountry,
    verifiedAt,
  } = registration;

  const facts: { label: string; value: string; number?: boolean }[] = [];
  if (organizationType) {
    facts.push({
      label: "Type",
      value: ORGANIZATION_REQUIREMENTS[organizationType].label,
    });
  }
  if (registeredCountry) {
    facts.push({
      label: "Registered in",
      value: countryName(registeredCountry),
    });
  }
  if (registrationNumber) {
    // One click selects the whole number, for pasting into a register search.
    facts.push({
      label: "Registration number",
      value: registrationNumber,
      number: true,
    });
  }
  if (verifiedAt !== null) {
    facts.push({
      label: "Verified on",
      value: DATE.format(verifiedAt),
    });
  }

  if (facts.length === 0) return null;

  return (
    <Card className="gap-0 ring-primary/10">
      <CardHeading
        icon={BadgeCheck}
        title="Verified organization"
        description="GoUplift checked its documents and owners"
      />
      <CardContent className="space-y-4 pt-5">
        <dl className="grid gap-x-8 gap-y-5 sm:grid-cols-2 lg:grid-cols-4">
          {facts.map((fact) => (
            <div key={fact.label} className="min-w-0 space-y-1">
              <dt className="text-sm text-primary/70">{fact.label}</dt>
              <dd
                className={cn(
                  "font-semibold break-words text-primary",
                  fact.number && "tabular-nums select-all",
                )}
              >
                {fact.value}
              </dd>
            </div>
          ))}
        </dl>
        {registrationNumber && (
          <p className="max-w-2xl text-sm text-primary/70">
            This is the number on its registration certificate. You can look it
            up with the register of the body that registered it.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
