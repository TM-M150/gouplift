"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { IconArrowLeft, IconArrowRight } from "@tabler/icons-react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@gouplift/backend/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/components/web/admin/utils";
import { AuthNotice } from "@/components/web/auth/auth-form-parts";
import { FormShell } from "@/components/web/form-shell";
import { focusFieldElement } from "@/components/web/focus-field";
import { formatKes } from "@/components/web/kyc/format";
import { ReviewSummary } from "@/components/web/kyc/kyc-documents";
import {
  GuidanceDisclosure,
  INPUT_CLASS,
  KycGuidance,
  KycField,
  SELECT_CLASS,
  STEP_TITLE_CLASS,
  StepProgress,
  describedBy,
} from "@/components/web/kyc/kyc-parts";
import { useDocumentUpload } from "@/components/web/kyc/use-document-upload";
import { useLeaveWarning } from "@/components/web/kyc/use-leave-warning";
import { DocumentUploadSlot } from "@/components/web/organization/document-upload-slot";
import {
  AnswersFields,
  BASIS_SHORT_LABELS,
  EMPTY_DECLARATIONS,
  newOwnerDraft,
  ownersToInput,
  type DeclarationsDraft,
  type OwnerDraft,
} from "@/components/web/organization/organization-declarations";
import { firstWithError, parseAmount } from "@/lib/kyc-form";
import {
  BASICS_FIELDS,
  answersFocusOrder,
  fieldElementId,
  organizationFormErrors,
} from "@/lib/organization-form";
import { cn } from "@/lib/utils";
import { countryName } from "@gouplift/shared/countries";
import { KYC_ID_TYPE_LABELS, normalizeIdNumber } from "@gouplift/shared/kyc";
import {
  ORGANIZATION_REQUIREMENTS,
  ORGANIZATION_TYPES,
  getDocumentSlots,
  type DocumentType,
  type OrganizationType,
} from "@gouplift/shared/organization-verification";
import { EXPECTED_TIMELINE_LABELS } from "@gouplift/shared/risk";
import {
  organizationAnswersSchema,
  organizationBasicsSchema,
  organizationDetailsSchema,
} from "@gouplift/shared/validations/organization";

// Lets <SelectValue> show the friendly label rather than the raw enum value.
const TYPE_ITEMS: Record<string, string> = Object.fromEntries(
  ORGANIZATION_TYPES.map((type) => [
    type,
    ORGANIZATION_REQUIREMENTS[type].label,
  ]),
);

function isOrganizationType(value: string | null): value is OrganizationType {
  return (
    value !== null && (ORGANIZATION_TYPES as readonly string[]).includes(value)
  );
}

const STEPS = [
  {
    title: "About the organization",
    description:
      "Enter its details exactly as they appear on your registration certificate, so we can match them.",
  },
  {
    title: "The money and the people",
    description:
      "The law asks us to know who we pay, roughly how much, and who owns or controls the organization. We use this to decide how closely to check, never to judge your cause.",
  },
  {
    title: "Documents and a last look",
    description:
      "Check what you've told us, then add clear scans or photos of your documents.",
  },
] as const;
const LAST_STEP = STEPS.length - 1;

// On a phone the form has no card around it, like the edit form's.
const FLAT_ON_PHONE =
  "max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none";

interface Basics {
  name: string;
  organizationType: OrganizationType | null;
  registrationNumber: string;
  description: string;
  website: string;
  contactEmail: string;
  contactPhone: string;
}

const EMPTY_BASICS: Basics = {
  name: "",
  organizationType: null,
  registrationNumber: "",
  description: "",
  website: "",
  contactEmail: "",
  contactPhone: "",
};

// The name each value is filed under in the rules, where it differs.
const RULE_NAME: Partial<Record<keyof DeclarationsDraft, string>> = {
  expectedAmount: "expectedAmountKes",
  acknowledged: "prohibitedActivitiesAcknowledged",
};

type FilesBySlot = Partial<Record<DocumentType, File[]>>;

/** One person on the list, in a line a person can check at a glance. */
function describeOwner(owner: OwnerDraft): string {
  const share =
    owner.basis !== "SENIOR_MANAGING_OFFICIAL" && owner.ownershipPercent.trim()
      ? ` (${owner.ownershipPercent.trim().replace(/%$/, "")}%)`
      : "";
  return `${owner.fullName.trim()}, ${KYC_ID_TYPE_LABELS[owner.idType]} ${normalizeIdNumber(owner.idNumber)}, ${BASIS_SHORT_LABELS[owner.basis].toLowerCase()}${share}`;
}

export function OrganizationForm() {
  const router = useRouter();
  const createOrganization = useMutation(api.organizations.createOrganization);
  const { upload, discard } = useDocumentUpload();

  const [basics, setBasics] = React.useState<Basics>(EMPTY_BASICS);
  const [declarations, setDeclarations] =
    React.useState<DeclarationsDraft>(EMPTY_DECLARATIONS);
  const [owners, setOwners] = React.useState<OwnerDraft[]>(() => [
    newOwnerDraft(),
  ]);
  const [files, setFiles] = React.useState<FilesBySlot>({});
  const [missing, setMissing] = React.useState<ReadonlySet<DocumentType>>(
    new Set(),
  );
  const [step, setStep] = React.useState(0);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  const [touched, setTouched] = React.useState(false);
  // True after "Change" on the last step: Continue then goes straight back.
  const [fromReview, setFromReview] = React.useState(false);

  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const focusAfterStep = React.useRef<string | null>(null);
  const focusAfterErrors = React.useRef<string | null>(null);
  const shownStep = React.useRef(0);

  const slots = React.useMemo(
    () =>
      basics.organizationType ? getDocumentSlots(basics.organizationType) : [],
    [basics.organizationType],
  );
  const fileCount = Object.values(files).reduce(
    (total, list) => total + (list?.length ?? 0),
    0,
  );

  // Nothing here is kept anywhere until it is sent (an ID number has no
  // business in the browser's storage), so closing it by mistake loses it all.
  useLeaveWarning((touched || fileCount > 0) && !sent);

  // On a new step: to its heading, or to the field that needs fixing.
  React.useEffect(() => {
    // Only when the step really changed, not when the form first appears.
    if (shownStep.current === step) return;
    shownStep.current = step;
    const key = focusAfterStep.current;
    focusAfterStep.current = null;
    if (key) {
      focusFieldElement(fieldElementId(key));
      return;
    }
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ block: "start" });
  }, [step]);

  // To the first wrong field once the problems are on the page: a message
  // that wasn't there before can't be focused until it is.
  React.useEffect(() => {
    const key = focusAfterErrors.current;
    if (!key) return;
    focusAfterErrors.current = null;
    focusFieldElement(fieldElementId(key));
  }, [errors]);

  function clearErrors(names: readonly string[]) {
    // Whatever was said to be wrong with it is no longer known to be.
    setErrors((previous) => {
      if (!names.some((name) => name in previous)) return previous;
      const next = { ...previous };
      for (const name of names) delete next[name];
      return next;
    });
  }

  function updateBasics<K extends Exclude<keyof Basics, "organizationType">>(
    key: K,
    value: Basics[K],
  ) {
    setBasics((previous) => ({ ...previous, [key]: value }));
    setTouched(true);
    clearErrors([key]);
  }

  function updateDeclaration<K extends keyof DeclarationsDraft>(
    key: K,
    value: DeclarationsDraft[K],
  ) {
    setDeclarations((previous) => ({ ...previous, [key]: value }));
    setTouched(true);
    const cleared = [RULE_NAME[key] ?? key];
    if (key === "pepDeclared") cleared.push("pepDetails");
    clearErrors(cleared);
  }

  function patchOwner(key: string, patch: Partial<OwnerDraft>) {
    setOwners((previous) =>
      previous.map((owner) =>
        owner.key === key ? { ...owner, ...patch } : owner,
      ),
    );
    setTouched(true);
    // A share or an answer changed here can settle a problem with the list or
    // with the organization's own answer about public positions.
    clearErrors([
      ...Object.keys(patch).map((field) => `${key}-${field}`),
      "beneficialOwners",
      ...("pepDeclared" in patch ? ["pepDeclared"] : []),
    ]);
  }

  function changeOwners(next: OwnerDraft[]) {
    setOwners(next);
    setTouched(true);
    clearErrors(["beneficialOwners"]);
  }

  function handleTypeChange(value: string | null) {
    if (!isOrganizationType(value)) return;
    setBasics((previous) => ({ ...previous, organizationType: value }));
    setTouched(true);
    clearErrors(["organizationType"]);
    setMissing(new Set());

    // Keep files for documents the new type still asks for; drop the rest.
    const stillAsked = new Set(
      getDocumentSlots(value).map((slot) => slot.documentType),
    );
    discard(
      Object.entries(files)
        .filter(([slot]) => !stillAsked.has(slot as DocumentType))
        .flatMap(([, dropped]) => dropped ?? []),
    );
    setFiles((previous) => {
      const next: FilesBySlot = {};
      for (const slot of stillAsked) {
        if (previous[slot]) next[slot] = previous[slot];
      }
      return next;
    });
  }

  function handleFilesChange(documentType: DocumentType, next: File[]) {
    discard((files[documentType] ?? []).filter((file) => !next.includes(file)));
    setFiles((previous) => ({ ...previous, [documentType]: next }));
    if (next.length > 0 && missing.has(documentType)) {
      const remaining = new Set(missing);
      remaining.delete(documentType);
      setMissing(remaining);
    }
  }

  const basicsInput = () => ({
    name: basics.name,
    organizationType: basics.organizationType ?? undefined,
    registrationNumber: basics.registrationNumber,
    description: basics.description,
    website: basics.website,
    contactEmail: basics.contactEmail,
    contactPhone: basics.contactPhone,
  });
  const answersInput = () => ({
    registeredCountry: declarations.registeredCountry,
    expectedAmountKes: parseAmount(declarations.expectedAmount),
    expectedTimeline: declarations.expectedTimeline || undefined,
    beneficialOwners: ownersToInput(owners),
    // null until they answer: a question left blank is not a "no".
    pepDeclared: declarations.pepDeclared ?? undefined,
    pepDetails: declarations.pepDeclared ? declarations.pepDetails : undefined,
    prohibitedActivitiesAcknowledged: declarations.acknowledged || undefined,
  });

  // What is wrong with a step's answers, by place on the form. Empty if nothing is.
  function check(which: 0 | 1): Record<string, string> {
    const result =
      which === 0
        ? organizationBasicsSchema.safeParse(basicsInput())
        : organizationAnswersSchema.safeParse(answersInput());
    return result.success
      ? {}
      : organizationFormErrors(
          result.error.issues,
          owners.map((owner) => owner.key),
        );
  }

  const orderFor = (which: 0 | 1): readonly string[] =>
    which === 0
      ? BASICS_FIELDS
      : answersFocusOrder(owners.map((owner) => owner.key));

  function goTo(next: number, focus?: string) {
    focusAfterStep.current = focus ?? null;
    setStep(next);
  }

  function showProblems(found: Record<string, string>, on: 0 | 1) {
    setErrors(found);
    const first = firstWithError(found, orderFor(on));
    if (step === on) {
      focusAfterErrors.current = first;
    } else {
      goTo(on, first ?? undefined);
    }
  }

  function handleBack() {
    setFormError(null);
    setFromReview(false);
    goTo(step - 1);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (step < LAST_STEP) {
      const found = check(step as 0 | 1);
      if (Object.keys(found).length > 0) {
        showProblems(found, step as 0 | 1);
        return;
      }
      setErrors({});
      if (fromReview) {
        setFromReview(false);
        goTo(LAST_STEP);
      } else {
        goTo(step + 1);
      }
      return;
    }

    // Sending: every step is checked again, in case one was changed from here.
    for (const which of [0, 1] as const) {
      const found = check(which);
      if (Object.keys(found).length > 0) {
        showProblems(found, which);
        return;
      }
    }
    const parsed = organizationDetailsSchema.safeParse({
      ...basicsInput(),
      ...answersInput(),
    });
    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ??
          "Please check your details and try again.",
      );
      return;
    }
    const details = parsed.data;

    const missingSlots = slots.filter(
      (slot) => slot.required && !files[slot.documentType]?.length,
    );
    if (missingSlots.length > 0) {
      setMissing(new Set(missingSlots.map((slot) => slot.documentType)));
      setFormError(
        `Add the required documents: ${missingSlots.map((slot) => slot.label).join(", ")}.`,
      );
      return;
    }
    setMissing(new Set());

    setSubmitting(true);
    try {
      const documents = await Promise.all(
        slots.flatMap((slot) =>
          (files[slot.documentType] ?? []).map(async (file) => ({
            documentType: slot.documentType,
            storageId: await upload(file),
            fileName: file.name,
          })),
        ),
      );

      const { slug } = await createOrganization({ ...details, documents });

      setSent(true);
      toast.success("Organization submitted", {
        description: `${details.name} is under review. We'll verify your documents.`,
      });
      router.push(`/organizations/${slug}/dashboard`);
    } catch (err) {
      const message = errorMessage(err);
      setFormError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  function changeStep(target: 0 | 1) {
    setFromReview(true);
    goTo(target);
  }

  const amount = parseAmount(declarations.expectedAmount);
  const type = basics.organizationType;
  const summary = [
    {
      title: "About the organization",
      onEdit: () => changeStep(0),
      rows: [
        { label: "Name", value: basics.name.trim() },
        {
          label: "Type",
          value: type ? ORGANIZATION_REQUIREMENTS[type].label : "",
        },
        {
          label: "Registration number",
          value: basics.registrationNumber.trim(),
        },
        { label: "Description", value: basics.description.trim() },
        { label: "Website", value: basics.website.trim() },
        { label: "Contact email", value: basics.contactEmail.trim() },
        { label: "Contact phone", value: basics.contactPhone.trim() },
      ].filter((row) => row.value !== ""),
    },
    {
      title: "The money and the people",
      onEdit: () => changeStep(1),
      rows: [
        {
          label: "Registered in",
          value: countryName(declarations.registeredCountry),
        },
        {
          label: "You expect to raise",
          value: Number.isFinite(amount)
            ? `${formatKes(amount)}${
                declarations.expectedTimeline
                  ? `, ${EXPECTED_TIMELINE_LABELS[declarations.expectedTimeline].toLowerCase()}`
                  : ""
              }`
            : "",
        },
        ...owners.map((owner, index) => ({
          label: `Person ${index + 1}`,
          value: describeOwner(owner),
        })),
        {
          label: "Public position",
          value: declarations.pepDeclared
            ? `Yes: ${declarations.pepDetails.trim()}`
            : "No",
        },
      ],
    },
  ];

  const info = STEPS[step];

  return (
    <FormShell
      className={FLAT_ON_PHONE}
      preview={<KycGuidance kind="organization" />}
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex min-w-0 flex-col gap-6 py-2 sm:p-8 lg:p-10"
      >
        {step === 0 && <GuidanceDisclosure kind="organization" />}

        <div className="space-y-4">
          <StepProgress current={step + 1} total={STEPS.length} />
          <div className="space-y-2">
            <h2 ref={headingRef} tabIndex={-1} className={STEP_TITLE_CLASS}>
              {info.title}
            </h2>
            <p className="text-sm text-pretty text-muted-foreground">
              {info.description}
            </p>
          </div>
        </div>

        <fieldset disabled={submitting} className="min-w-0 space-y-6">
          <legend className="sr-only">{info.title}</legend>

          {step === 0 && (
            <>
              <KycField
                id="org-name"
                label="Organization name"
                error={errors.name}
                hint="Use the exact name on your registration certificate."
              >
                <Input
                  id="org-name"
                  value={basics.name}
                  onChange={(event) => updateBasics("name", event.target.value)}
                  placeholder="e.g. Nakuru Youth Trust"
                  autoComplete="organization"
                  aria-invalid={!!errors.name}
                  aria-describedby={describedBy(
                    "org-name",
                    errors.name,
                    "hint",
                  )}
                  className={INPUT_CLASS}
                />
              </KycField>

              <KycField
                id="org-organizationType"
                label="Type of organization"
                error={errors.organizationType}
                hint={type ? ORGANIZATION_REQUIREMENTS[type].hint : undefined}
              >
                <Select
                  items={TYPE_ITEMS}
                  value={type}
                  onValueChange={handleTypeChange}
                >
                  <SelectTrigger
                    id="org-organizationType"
                    className={SELECT_CLASS}
                    aria-invalid={!!errors.organizationType}
                  >
                    <SelectValue placeholder="Choose a type" />
                  </SelectTrigger>
                  <SelectContent alignItemWithTrigger={false}>
                    {ORGANIZATION_TYPES.map((value) => (
                      <SelectItem key={value} value={value}>
                        {ORGANIZATION_REQUIREMENTS[value].label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </KycField>

              <KycField
                id="org-registrationNumber"
                label="Registration number"
                error={errors.registrationNumber}
                hint={
                  type === "OTHER"
                    ? "Used to check your organization. It is not shown on your public page."
                    : "Once you are verified, this number and the country you are registered in appear on your public page, so donors can look you up."
                }
              >
                <Input
                  id="org-registrationNumber"
                  value={basics.registrationNumber}
                  onChange={(event) =>
                    updateBasics("registrationNumber", event.target.value)
                  }
                  placeholder="As shown on your certificate"
                  autoComplete="off"
                  aria-invalid={!!errors.registrationNumber}
                  aria-describedby={describedBy(
                    "org-registrationNumber",
                    errors.registrationNumber,
                    "hint",
                  )}
                  className={INPUT_CLASS}
                />
              </KycField>

              <KycField
                id="org-description"
                label="Description (optional)"
                error={errors.description}
                aside={`${basics.description.length}/2000`}
              >
                <Textarea
                  id="org-description"
                  value={basics.description}
                  onChange={(event) =>
                    updateBasics("description", event.target.value)
                  }
                  placeholder="What does your organization do?"
                  className="min-h-28 px-3.5 py-3"
                  maxLength={2000}
                  aria-invalid={!!errors.description}
                  aria-describedby={describedBy(
                    "org-description",
                    errors.description,
                  )}
                />
              </KycField>

              <KycField
                id="org-website"
                label="Website (optional)"
                error={errors.website}
              >
                <Input
                  id="org-website"
                  type="url"
                  inputMode="url"
                  value={basics.website}
                  onChange={(event) =>
                    updateBasics("website", event.target.value)
                  }
                  placeholder="https://example.org"
                  autoComplete="url"
                  aria-invalid={!!errors.website}
                  aria-describedby={describedBy("org-website", errors.website)}
                  className={INPUT_CLASS}
                />
              </KycField>

              <div className="grid gap-6 sm:grid-cols-2">
                <KycField
                  id="org-contactEmail"
                  label="Contact email (optional)"
                  error={errors.contactEmail}
                >
                  <Input
                    id="org-contactEmail"
                    type="email"
                    value={basics.contactEmail}
                    onChange={(event) =>
                      updateBasics("contactEmail", event.target.value)
                    }
                    placeholder="hello@example.org"
                    autoComplete="email"
                    aria-invalid={!!errors.contactEmail}
                    aria-describedby={describedBy(
                      "org-contactEmail",
                      errors.contactEmail,
                    )}
                    className={INPUT_CLASS}
                  />
                </KycField>
                <KycField
                  id="org-contactPhone"
                  label="Contact phone (optional)"
                  error={errors.contactPhone}
                >
                  <Input
                    id="org-contactPhone"
                    type="tel"
                    value={basics.contactPhone}
                    onChange={(event) =>
                      updateBasics("contactPhone", event.target.value)
                    }
                    placeholder="0712 345 678"
                    autoComplete="tel"
                    aria-invalid={!!errors.contactPhone}
                    aria-describedby={describedBy(
                      "org-contactPhone",
                      errors.contactPhone,
                    )}
                    className={INPUT_CLASS}
                  />
                </KycField>
              </div>
            </>
          )}

          {step === 1 && (
            <AnswersFields
              draft={declarations}
              onChange={updateDeclaration}
              owners={owners}
              onOwnersChange={changeOwners}
              onOwnerPatch={patchOwner}
              errors={errors}
            />
          )}

          {step === 2 && (
            <>
              <ReviewSummary groups={summary} />
              <section
                aria-labelledby="org-documents-title"
                className="space-y-4"
              >
                <div className="space-y-1">
                  <h3
                    id="org-documents-title"
                    className="text-base font-semibold"
                  >
                    Verification documents
                  </h3>
                  <p className="text-sm text-pretty text-muted-foreground">
                    Upload clear scans or photos (PDF, JPG, PNG or WebP, up to
                    10 MB each). They&apos;re only used to verify your
                    organization and are never shown publicly.
                  </p>
                </div>
                {slots.map((slot) => (
                  <DocumentUploadSlot
                    key={slot.documentType}
                    slot={slot}
                    files={files[slot.documentType] ?? []}
                    onChange={(next) =>
                      handleFilesChange(slot.documentType, next)
                    }
                    disabled={submitting}
                    invalid={missing.has(slot.documentType)}
                  />
                ))}
              </section>
            </>
          )}
        </fieldset>

        {formError && <AuthNotice tone="error">{formError}</AuthNotice>}

        {/* Kept at the bottom of the screen on a phone, so Continue is never
            below the fold under a long list of people. Wider screens keep it
            in the flow. */}
        <div
          className={cn(
            "sticky bottom-0 z-20 -mx-4 flex items-center gap-3 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]",
            "sm:static sm:z-auto sm:mx-0 sm:border-t-0 sm:bg-transparent sm:p-0",
          )}
        >
          {step > 0 && (
            <Button
              type="button"
              variant="outline"
              size="lg"
              className="h-11 px-4"
              onClick={handleBack}
              disabled={submitting}
            >
              <IconArrowLeft data-icon="inline-start" aria-hidden />
              Back
            </Button>
          )}
          <Button
            type="submit"
            size="lg"
            className="h-11 flex-1 sm:flex-none sm:px-8"
            disabled={submitting}
          >
            {submitting ? (
              <>
                <Spinner className="mr-2" />
                Submitting…
              </>
            ) : step === LAST_STEP ? (
              "Submit for verification"
            ) : (
              <>
                Continue
                <IconArrowRight data-icon="inline-end" aria-hidden />
              </>
            )}
          </Button>
        </div>
      </form>
    </FormShell>
  );
}
