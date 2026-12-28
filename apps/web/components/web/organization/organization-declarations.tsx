"use client";

import * as React from "react";
import { IconInfoCircle, IconPlus, IconTrash } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  CHOICE_CARD_CLASS,
  INPUT_CLASS,
  KycField,
  SELECT_CLASS,
  describedBy,
} from "@/components/web/kyc/kyc-parts";
import { groupDigits, parseAmount as parseAmountText } from "@/lib/kyc-form";
import { cn } from "@/lib/utils";
import {
  BENEFICIAL_OWNER_BASES,
  BENEFICIAL_OWNER_BASIS_LABELS,
  BENEFICIAL_OWNER_THRESHOLD_PERCENT,
  MAX_BENEFICIAL_OWNERS,
  type BeneficialOwnerBasis,
} from "@gouplift/shared/beneficial-ownership";
import { HOME_COUNTRY, countryOptions } from "@gouplift/shared/countries";
import {
  KYC_ID_TYPES,
  KYC_ID_TYPE_LABELS,
  type KycIdType,
} from "@gouplift/shared/kyc";
import {
  EXPECTED_TIMELINES,
  EXPECTED_TIMELINE_LABELS,
  type ExpectedTimeline,
} from "@gouplift/shared/risk";

// The parts of the organization form that answer the AML policy's questions
// (5.7, 5.8, 6, 7, 9): where it is registered, what it expects to raise, who
// owns or controls it, whether any of its people hold a senior public position,
// and that its purpose isn't a prohibited one. The form checks the answers with
// packages/shared/src/validations/organization.ts, and the server checks them again.

const COUNTRIES = countryOptions();
const COUNTRY_ITEMS: Record<string, string> = Object.fromEntries(
  COUNTRIES.map((c) => [c.code, c.name]),
);
const TIMELINE_ITEMS: Record<string, string> = EXPECTED_TIMELINE_LABELS;
const ID_TYPE_ITEMS: Record<string, string> = KYC_ID_TYPE_LABELS;

// Short enough for a dropdown. The full wording shows under it once chosen.
export const BASIS_SHORT_LABELS: Record<BeneficialOwnerBasis, string> = {
  OWNERSHIP: `Owns ${BENEFICIAL_OWNER_THRESHOLD_PERCENT}% or more`,
  CONTROL: "Controls it in another way",
  SENIOR_MANAGING_OFFICIAL: "Senior managing official (nobody owns it)",
};

function isTimeline(value: string | null): value is ExpectedTimeline {
  return (
    value !== null && (EXPECTED_TIMELINES as readonly string[]).includes(value)
  );
}
function isIdType(value: string | null): value is KycIdType {
  return value !== null && (KYC_ID_TYPES as readonly string[]).includes(value);
}
function isBasis(value: string | null): value is BeneficialOwnerBasis {
  return (
    value !== null &&
    (BENEFICIAL_OWNER_BASES as readonly string[]).includes(value)
  );
}

// ---- Declarations ---------------------------------------------------------

export interface DeclarationsDraft {
  registeredCountry: string;
  expectedAmount: string;
  expectedTimeline: ExpectedTimeline | "";
  pepDeclared: boolean | null;
  pepDetails: string;
  acknowledged: boolean;
}

export const EMPTY_DECLARATIONS: DeclarationsDraft = {
  registeredCountry: HOME_COUNTRY,
  expectedAmount: "",
  expectedTimeline: "",
  pepDeclared: null,
  pepDetails: "",
  acknowledged: false,
};

/** "1,500,000" and "1 500 000" both mean 1500000. Anything else is left for the schema to refuse. */
export function parseAmount(text: string): number | undefined {
  const cleaned = text.replace(/[,\s]/g, "");
  return cleaned ? Number(cleaned) : undefined;
}

/**
 * The second step: where it is registered, what it expects to raise, who owns
 * or controls it, and the two confirmations. People come before the question
 * about public positions because their own answers decide what it must be.
 */
export function AnswersFields({
  draft,
  onChange,
  owners,
  onOwnersChange,
  onOwnerPatch,
  errors,
}: {
  draft: DeclarationsDraft;
  onChange: <K extends keyof DeclarationsDraft>(
    key: K,
    value: DeclarationsDraft[K],
  ) => void;
  owners: OwnerDraft[];
  onOwnersChange: (next: OwnerDraft[]) => void;
  onOwnerPatch: (key: string, patch: Partial<OwnerDraft>) => void;
  errors: Record<string, string>;
}) {
  const amount = parseAmountText(draft.expectedAmount);

  return (
    <>
      <KycField
        id="org-registeredCountry"
        label="Where is it registered?"
        error={errors.registeredCountry}
        hint={
          draft.registeredCountry !== HOME_COUNTRY
            ? "Organizations registered outside Kenya need an extra check by our compliance team, so it can take a little longer."
            : undefined
        }
      >
        <Select
          items={COUNTRY_ITEMS}
          value={draft.registeredCountry}
          onValueChange={(value) =>
            value && onChange("registeredCountry", value)
          }
        >
          <SelectTrigger
            id="org-registeredCountry"
            className={SELECT_CLASS}
            aria-invalid={!!errors.registeredCountry}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {COUNTRIES.map((country) => (
              <SelectItem key={country.code} value={country.code}>
                {country.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </KycField>

      <div className="grid gap-6 sm:grid-cols-2">
        <KycField
          id="org-expectedAmountKes"
          label="How much do you expect to raise?"
          error={errors.expectedAmountKes}
          hint="An estimate is fine. It doesn't limit your campaigns."
        >
          <div className="relative">
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-foreground/70"
            >
              KES
            </span>
            <Input
              id="org-expectedAmountKes"
              value={draft.expectedAmount}
              onChange={(event) =>
                onChange("expectedAmount", event.target.value)
              }
              onBlur={() => {
                // 500000 becomes 500,000 once they leave the box.
                if (Number.isInteger(amount) && amount > 0) {
                  onChange("expectedAmount", groupDigits(amount));
                }
              }}
              inputMode="numeric"
              placeholder="500,000"
              autoComplete="off"
              aria-invalid={!!errors.expectedAmountKes}
              aria-describedby={describedBy(
                "org-expectedAmountKes",
                errors.expectedAmountKes,
                "hint",
              )}
              className={cn(INPUT_CLASS, "pl-14")}
            />
          </div>
        </KycField>

        <KycField
          id="org-expectedTimeline"
          label="Over how long?"
          error={errors.expectedTimeline}
        >
          <Select
            items={TIMELINE_ITEMS}
            value={draft.expectedTimeline || null}
            onValueChange={(value) =>
              isTimeline(value) && onChange("expectedTimeline", value)
            }
          >
            <SelectTrigger
              id="org-expectedTimeline"
              className={SELECT_CLASS}
              aria-invalid={!!errors.expectedTimeline}
            >
              <SelectValue placeholder="Choose" />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {EXPECTED_TIMELINES.map((timeline) => (
                <SelectItem key={timeline} value={timeline}>
                  {EXPECTED_TIMELINE_LABELS[timeline]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </KycField>
      </div>

      <OwnersList
        owners={owners}
        onChange={onOwnersChange}
        onPatch={onOwnerPatch}
        errors={errors}
      />

      <fieldset className="min-w-0 space-y-3">
        <legend className="text-sm font-medium text-pretty">
          Does anyone who runs, owns or controls the organization hold, or has
          held, a senior public position, or is a close relative or associate of
          someone who does?
        </legend>
        <p className="text-sm text-pretty text-muted-foreground">
          For example a minister, MP, county governor or assembly member, a
          senior judge, military or police chief, a senior official of a state
          corporation, or a political party leader, in Kenya or abroad.
          Answering yes doesn&apos;t stop you. It just means our compliance
          officer approves the organization.
        </p>
        <RadioGroup
          id="org-pepDeclared"
          value={
            draft.pepDeclared === null ? "" : draft.pepDeclared ? "yes" : "no"
          }
          onValueChange={(value) => onChange("pepDeclared", value === "yes")}
          aria-invalid={!!errors.pepDeclared}
          aria-describedby={describedBy("org-pepDeclared", errors.pepDeclared)}
          className="grid gap-3 sm:grid-cols-2"
        >
          <label className={CHOICE_CARD_CLASS}>
            <RadioGroupItem value="no" />
            No
          </label>
          <label className={CHOICE_CARD_CLASS}>
            <RadioGroupItem value="yes" />
            Yes
          </label>
        </RadioGroup>
        {errors.pepDeclared && (
          <p
            id="org-pepDeclared-error"
            role="alert"
            className="text-sm text-destructive"
          >
            {errors.pepDeclared}
          </p>
        )}
      </fieldset>

      {draft.pepDeclared && (
        <KycField
          id="org-pepDetails"
          label="Who is it, and what is their role?"
          error={errors.pepDetails}
          aside={`${draft.pepDetails.length}/500`}
        >
          <Textarea
            id="org-pepDetails"
            value={draft.pepDetails}
            onChange={(event) => onChange("pepDetails", event.target.value)}
            placeholder="e.g. Our treasurer is a member of the county assembly."
            className="min-h-24 px-3.5 py-3"
            maxLength={500}
            aria-invalid={!!errors.pepDetails}
            aria-describedby={describedBy("org-pepDetails", errors.pepDetails)}
          />
        </KycField>
      )}

      <div className="space-y-2">
        <label className={cn(CHOICE_CARD_CLASS, "items-start")}>
          <Checkbox
            id="org-prohibitedActivitiesAcknowledged"
            checked={draft.acknowledged}
            onCheckedChange={(checked) =>
              onChange("acknowledged", checked === true)
            }
            aria-invalid={!!errors.prohibitedActivitiesAcknowledged}
            className="mt-0.5"
          />
          <span className="leading-snug text-pretty">
            I confirm the organization&apos;s money is not for violence,
            terrorism, hate, human trafficking, illegal weapons or drugs,
            illegal gambling, a pyramid or Ponzi scheme, or anything else
            unlawful.
          </span>
        </label>
        {errors.prohibitedActivitiesAcknowledged && (
          <p role="alert" className="text-sm text-destructive">
            {errors.prohibitedActivitiesAcknowledged}
          </p>
        )}
      </div>
    </>
  );
}

// ---- Who owns or controls it ----------------------------------------------

export interface OwnerDraft {
  key: string;
  fullName: string;
  idType: KycIdType;
  idNumber: string;
  basis: BeneficialOwnerBasis;
  ownershipPercent: string;
  role: string;
  residenceCountry: string;
  pepDeclared: boolean;
}

/**
 * A blank person to fill in. The key comes from the people already listed, not
 * from a counter, so the server and the browser agree on it when the page is
 * first drawn.
 */
export function newOwnerDraft(
  existing: readonly OwnerDraft[] = [],
): OwnerDraft {
  const highest = existing.reduce(
    (max, owner) => Math.max(max, Number(owner.key.replace("owner-", "")) || 0),
    0,
  );
  return {
    key: `owner-${highest + 1}`,
    fullName: "",
    idType: "NATIONAL_ID",
    idNumber: "",
    basis: "OWNERSHIP",
    ownershipPercent: "",
    role: "",
    residenceCountry: HOME_COUNTRY,
    pepDeclared: false,
  };
}

/** The drafts as the schema wants them: a share is a number, and only where one is asked for. */
export function ownersToInput(owners: readonly OwnerDraft[]) {
  return owners.map((owner) => {
    const percent = owner.ownershipPercent.trim();
    return {
      fullName: owner.fullName,
      idType: owner.idType,
      idNumber: owner.idNumber,
      basis: owner.basis,
      ownershipPercent:
        owner.basis !== "SENIOR_MANAGING_OFFICIAL" && percent
          ? Number(percent.replace(/%$/, ""))
          : undefined,
      role: owner.role.trim() || undefined,
      residenceCountry: owner.residenceCountry,
      pepDeclared: owner.pepDeclared,
    };
  });
}

function OwnersList({
  owners,
  onChange,
  onPatch,
  errors,
}: {
  owners: OwnerDraft[];
  onChange: (next: OwnerDraft[]) => void;
  onPatch: (key: string, patch: Partial<OwnerDraft>) => void;
  errors: Record<string, string>;
}) {
  return (
    <section aria-labelledby="org-owners-title" className="min-w-0 space-y-4">
      <div className="space-y-2">
        <h3 id="org-owners-title" className="text-base font-semibold">
          Who owns or controls it
        </h3>
        <p className="text-sm text-pretty text-muted-foreground">
          List every person who owns {BENEFICIAL_OWNER_THRESHOLD_PERCENT}% or
          more of the organization, or controls it in another way, for example
          through a trust, a nominee, a veto, or by appointing the board. If
          nobody does, name its senior managing official, such as the chair or
          chief executive, and choose that option. You&apos;ll upload their IDs
          on the last step.
        </p>
      </div>

      {errors.beneficialOwners && (
        <p
          id="org-beneficialOwners"
          tabIndex={-1}
          role="alert"
          className="flex gap-2 rounded-2xl bg-destructive/10 p-3 text-sm text-destructive"
        >
          <IconInfoCircle className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>{errors.beneficialOwners}</span>
        </p>
      )}

      {owners.map((owner, index) => (
        <OwnerFields
          key={owner.key}
          index={index}
          owner={owner}
          errors={errors}
          canRemove={owners.length > 1}
          onChange={(patch) => onPatch(owner.key, patch)}
          onRemove={() => onChange(owners.filter((o) => o.key !== owner.key))}
        />
      ))}

      <Button
        type="button"
        variant="outline"
        size="lg"
        className="h-11 px-4"
        disabled={owners.length >= MAX_BENEFICIAL_OWNERS}
        onClick={() => onChange([...owners, newOwnerDraft(owners)])}
      >
        <IconPlus data-icon="inline-start" aria-hidden />
        Add another person
      </Button>
    </section>
  );
}

export function OwnerFields({
  index,
  owner,
  disabled,
  canRemove,
  errors = {},
  onChange,
  onRemove,
}: {
  index: number;
  owner: OwnerDraft;
  disabled?: boolean;
  canRemove: boolean;
  /** What is wrong, by "<person's key>-<field>". The reviewer's form has none. */
  errors?: Record<string, string>;
  onChange: (patch: Partial<OwnerDraft>) => void;
  onRemove: () => void;
}) {
  const id = (name: string) => `${owner.key}-${name}`;
  const error = (name: string) => errors[id(name)];
  const showShare = owner.basis !== "SENIOR_MANAGING_OFFICIAL";

  return (
    <fieldset className="min-w-0 space-y-5 rounded-2xl border bg-muted/30 p-4 sm:p-5">
      <div className="flex items-center justify-between gap-3">
        <legend className="text-sm font-semibold">Person {index + 1}</legend>
        {canRemove && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={disabled}
            onClick={onRemove}
            aria-label={`Remove person ${index + 1}`}
          >
            <IconTrash data-icon="inline-start" aria-hidden />
            Remove
          </Button>
        )}
      </div>

      <KycField
        id={id("fullName")}
        label="Full name"
        error={error("fullName")}
        hint="As it appears on their ID."
      >
        <Input
          id={id("fullName")}
          value={owner.fullName}
          onChange={(event) => onChange({ fullName: event.target.value })}
          autoComplete="off"
          aria-invalid={!!error("fullName")}
          aria-describedby={describedBy(
            id("fullName"),
            error("fullName"),
            "hint",
          )}
          className={INPUT_CLASS}
          disabled={disabled}
        />
      </KycField>

      <div className="grid gap-5 sm:grid-cols-2">
        <KycField id={id("idType")} label="ID type" error={error("idType")}>
          <Select
            items={ID_TYPE_ITEMS}
            value={owner.idType}
            onValueChange={(value) =>
              isIdType(value) && onChange({ idType: value })
            }
            disabled={disabled}
          >
            <SelectTrigger
              id={id("idType")}
              className={SELECT_CLASS}
              aria-invalid={!!error("idType")}
            >
              <SelectValue />
            </SelectTrigger>
            <SelectContent alignItemWithTrigger={false}>
              {KYC_ID_TYPES.map((type) => (
                <SelectItem key={type} value={type}>
                  {KYC_ID_TYPE_LABELS[type]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </KycField>
        <KycField
          id={id("idNumber")}
          label={owner.idType === "PASSPORT" ? "Passport number" : "ID number"}
          error={error("idNumber")}
        >
          <Input
            id={id("idNumber")}
            value={owner.idNumber}
            onChange={(event) => onChange({ idNumber: event.target.value })}
            inputMode={owner.idType === "PASSPORT" ? "text" : "numeric"}
            autoComplete="off"
            aria-invalid={!!error("idNumber")}
            aria-describedby={describedBy(id("idNumber"), error("idNumber"))}
            className={INPUT_CLASS}
            disabled={disabled}
          />
        </KycField>
      </div>

      <KycField
        id={id("basis")}
        label="How do they own or control it?"
        error={error("basis")}
        hint={BENEFICIAL_OWNER_BASIS_LABELS[owner.basis]}
      >
        <Select
          items={BASIS_SHORT_LABELS}
          value={owner.basis}
          onValueChange={(value) =>
            isBasis(value) &&
            onChange({
              basis: value,
              // A senior managing official has no share to declare.
              ...(value === "SENIOR_MANAGING_OFFICIAL"
                ? { ownershipPercent: "" }
                : {}),
            })
          }
          disabled={disabled}
        >
          <SelectTrigger
            id={id("basis")}
            className={SELECT_CLASS}
            aria-invalid={!!error("basis")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {BENEFICIAL_OWNER_BASES.map((basis) => (
              <SelectItem key={basis} value={basis}>
                {BASIS_SHORT_LABELS[basis]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </KycField>

      <div className="grid gap-5 sm:grid-cols-2">
        {showShare && (
          <KycField
            id={id("ownershipPercent")}
            label={
              owner.basis === "CONTROL" ? "Share owned (if any)" : "Share owned"
            }
            error={error("ownershipPercent")}
          >
            <div className="relative">
              <Input
                id={id("ownershipPercent")}
                value={owner.ownershipPercent}
                onChange={(event) =>
                  onChange({ ownershipPercent: event.target.value })
                }
                inputMode="decimal"
                placeholder="e.g. 25"
                autoComplete="off"
                aria-invalid={!!error("ownershipPercent")}
                aria-describedby={describedBy(
                  id("ownershipPercent"),
                  error("ownershipPercent"),
                )}
                className={cn(INPUT_CLASS, "pr-9")}
                disabled={disabled}
              />
              <span
                aria-hidden
                className="pointer-events-none absolute inset-y-0 right-3.5 flex items-center text-sm text-foreground/70"
              >
                %
              </span>
            </div>
          </KycField>
        )}
        <KycField
          id={id("role")}
          label="Their role (optional)"
          error={error("role")}
        >
          <Input
            id={id("role")}
            value={owner.role}
            onChange={(event) => onChange({ role: event.target.value })}
            placeholder="e.g. Chairperson"
            autoComplete="off"
            aria-invalid={!!error("role")}
            aria-describedby={describedBy(id("role"), error("role"))}
            className={INPUT_CLASS}
            disabled={disabled}
          />
        </KycField>
      </div>

      <KycField
        id={id("residenceCountry")}
        label="Where do they live?"
        error={error("residenceCountry")}
      >
        <Select
          items={COUNTRY_ITEMS}
          value={owner.residenceCountry}
          onValueChange={(value) =>
            value && onChange({ residenceCountry: value })
          }
          disabled={disabled}
        >
          <SelectTrigger
            id={id("residenceCountry")}
            className={SELECT_CLASS}
            aria-invalid={!!error("residenceCountry")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent alignItemWithTrigger={false}>
            {COUNTRIES.map((country) => (
              <SelectItem key={country.code} value={country.code}>
                {country.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </KycField>

      <label className={cn(CHOICE_CARD_CLASS, "items-start bg-card")}>
        <Checkbox
          id={id("pepDeclared")}
          checked={owner.pepDeclared}
          onCheckedChange={(checked) =>
            onChange({ pepDeclared: checked === true })
          }
          disabled={disabled}
          className="mt-0.5"
        />
        <span className="leading-snug text-pretty">
          This person holds, or has held, a senior public position, or is a
          close relative or associate of someone who does.
        </span>
      </label>
    </fieldset>
  );
}
