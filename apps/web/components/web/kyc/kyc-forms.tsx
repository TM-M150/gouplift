"use client";

import * as React from "react";
import {
  IconArrowLeft,
  IconArrowRight,
  IconInfoCircle,
} from "@tabler/icons-react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@gouplift/backend/api";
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
import { Spinner } from "@/components/ui/spinner";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/components/web/admin/utils";
import { AuthNotice } from "@/components/web/auth/auth-form-parts";
import { formatKes } from "@/components/web/kyc/format";
import {
  DocumentsSection,
  ReviewSummary,
  useKycFiles,
} from "@/components/web/kyc/kyc-documents";
import {
  CHOICE_CARD_CLASS,
  INPUT_CLASS,
  KycField,
  STEP_TITLE_CLASS,
  StepProgress,
  describedBy,
} from "@/components/web/kyc/kyc-parts";
import { useLeaveWarning } from "@/components/web/kyc/use-leave-warning";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";
import {
  fieldErrors,
  firstWithError,
  groupDigits,
  parseAmount,
} from "@/lib/kyc-form";
import {
  HOME_COUNTRY,
  countryName,
  countryOptions,
} from "@gouplift/shared/countries";
import {
  KYC_ID_TYPES,
  KYC_ID_TYPE_LABELS,
  getKycDocumentSlots,
  normalizeIdNumber,
  normalizeKenyanMobile,
  normalizeKraPin,
  tierNeededForAmount,
  tierPayoutLimitKes,
  type KycIdType,
} from "@gouplift/shared/kyc";
import {
  EXPECTED_TIMELINES,
  EXPECTED_TIMELINE_LABELS,
  type ExpectedTimeline,
} from "@gouplift/shared/risk";
import {
  kycIdentityDetailsSchema,
  kycMoneyDetailsSchema,
  kycTier1DetailsSchema,
  kycTier2DetailsSchema,
} from "@gouplift/shared/validations/kyc";

const TIMELINE_ITEMS: Record<string, string> = EXPECTED_TIMELINE_LABELS;

function isTimeline(value: string | null): value is ExpectedTimeline {
  return (
    value !== null && (EXPECTED_TIMELINES as readonly string[]).includes(value)
  );
}

function isIdType(value: string | null): value is KycIdType {
  return value !== null && (KYC_ID_TYPES as readonly string[]).includes(value);
}

/** Puts the cursor in a field by the id its error is filed under. */
function focusField(field: string) {
  const element = document.getElementById(`kyc-${field}`);
  if (!element) return;
  let target: HTMLElement | null | undefined;
  if (element.matches("input[aria-hidden=true]")) {
    // A checkbox's id sits on a hidden input. The box itself is beside it.
    target = element
      .closest("label")
      ?.querySelector<HTMLElement>("[role=checkbox]");
  } else if (element.matches("input, textarea, button, select")) {
    target = element;
  } else {
    // A group of choices: the first one.
    target = element.querySelector<HTMLElement>("[role=radio]");
  }
  target?.focus();
}

// The fields of each step, in the order they are on the page. Their names are
// the ones the rules (shared/validations/kyc.ts) report errors under.
const IDENTITY_FIELDS = [
  "legalName",
  "idType",
  "idNumber",
  "phoneNumber",
  "residenceCountry",
] as const;
const MONEY_FIELDS = [
  "campaignPurpose",
  "expectedAmountKes",
  "expectedTimeline",
  "pepDeclared",
  "pepDetails",
  "prohibitedActivitiesAcknowledged",
] as const;

const TIER1_STEPS = [
  {
    title: "About you",
    description:
      "Enter your details exactly as they appear on your ID, so we can match them.",
  },
  {
    title: "About the money",
    description:
      "The law asks us to know who we pay and roughly how much. We use this to decide how closely to check, never to judge your cause.",
  },
  {
    title: "Your ID and a last look",
    description:
      "Check what you've told us, then add clear photos of your ID: all four corners visible, nothing covered, no glare over the text.",
  },
] as const;
const LAST_STEP = TIER1_STEPS.length - 1;

interface Tier1Values {
  legalName: string;
  idType: KycIdType;
  idNumber: string;
  /** null until typed in: the account's own number shows until then. */
  phoneNumber: string | null;
  residenceCountry: string;
  campaignPurpose: string;
  expectedAmount: string;
  expectedTimeline: ExpectedTimeline | "";
  // null until they answer: a PEP question left blank is not a "no".
  pepDeclared: boolean | null;
  pepDetails: string;
  acknowledged: boolean;
}

const EMPTY_TIER1: Tier1Values = {
  legalName: "",
  idType: "NATIONAL_ID",
  idNumber: "",
  phoneNumber: null,
  residenceCountry: HOME_COUNTRY,
  campaignPurpose: "",
  expectedAmount: "",
  expectedTimeline: "",
  pepDeclared: null,
  pepDetails: "",
  acknowledged: false,
};

// The name each value is filed under in the rules, where it differs.
const RULE_NAME: Partial<Record<keyof Tier1Values, string>> = {
  expectedAmount: "expectedAmountKes",
  acknowledged: "prohibitedActivitiesAcknowledged",
};

/** What the amount they expect to raise means for the levels, in a sentence. */
function amountHint(amountKes: number): string {
  const one = formatKes(tierPayoutLimitKes(1));
  const two = formatKes(tierPayoutLimitKes(2));
  switch (tierNeededForAmount(amountKes)) {
    case 1:
      return `Level 1 covers this: we can pay out up to ${one} to you in total.`;
    case 2:
      return `That is more than Level 1 can be paid out (${one}), so you will need Level 2 as well.`;
    case 3:
      return `That is more than Level 2 can be paid out (${two}). Anything above it needs extra checks and approval from our compliance team.`;
  }
}

function FormButtons({
  canGoBack,
  onBack,
  submitting,
  last,
  sendLabel,
}: {
  canGoBack: boolean;
  onBack: () => void;
  submitting: boolean;
  last: boolean;
  sendLabel: string;
}) {
  return (
    <div className="flex items-center gap-3">
      {canGoBack && (
        <Button
          type="button"
          variant="outline"
          size="lg"
          className="h-11 px-4"
          onClick={onBack}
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
            Sending…
          </>
        ) : last ? (
          sendLabel
        ) : (
          <>
            Continue
            <IconArrowRight data-icon="inline-end" aria-hidden />
          </>
        )}
      </Button>
    </div>
  );
}

// Level 1: who you are, in three steps.
export function Tier1Form() {
  const submitKyc = useMutation(api.kyc.submitKycTier1);
  const { data: session } = authClient.useSession();

  const [values, setValues] = React.useState<Tier1Values>(EMPTY_TIER1);
  const [step, setStep] = React.useState(0);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [sent, setSent] = React.useState(false);
  // True after "Change" on the last step: Continue then goes straight back.
  const [fromReview, setFromReview] = React.useState(false);

  const headingRef = React.useRef<HTMLHeadingElement>(null);
  const focusAfterStep = React.useRef<string | null>(null);
  const shownStep = React.useRef(0);

  const countries = React.useMemo(() => countryOptions(), []);
  const countryItems = React.useMemo(
    () => Object.fromEntries(countries.map((c) => [c.code, c.name])),
    [countries],
  );
  const slots = React.useMemo(
    () => getKycDocumentSlots(1, values.idType),
    [values.idType],
  );
  const documents = useKycFiles(slots);

  // The number the account was made with is very likely the one in their own
  // name, so it is there to start with. Not kept as the value until they type.
  const accountPhone = React.useMemo(() => {
    const own = session?.user?.phoneNumber;
    return own && normalizeKenyanMobile(own) ? own : "";
  }, [session]);
  const phoneNumber = values.phoneNumber ?? accountPhone;
  const phoneFromAccount = values.phoneNumber === null && accountPhone !== "";

  const [touched, setTouched] = React.useState(false);
  useLeaveWarning((touched || documents.count > 0) && !sent);

  // On a new step: to its heading, or to the field that needs fixing.
  React.useEffect(() => {
    // Only when the step really changed, not when the form first appears.
    if (shownStep.current === step) return;
    shownStep.current = step;
    const field = focusAfterStep.current;
    focusAfterStep.current = null;
    if (field) {
      focusField(field);
      return;
    }
    headingRef.current?.focus({ preventScroll: true });
    headingRef.current?.scrollIntoView({ block: "start" });
  }, [step]);

  function update<K extends keyof Tier1Values>(key: K, value: Tier1Values[K]) {
    setValues((previous) => ({ ...previous, [key]: value }));
    setTouched(true);
    // Whatever was said to be wrong with it is no longer known to be.
    const cleared = new Set([RULE_NAME[key] ?? key]);
    if (key === "idType") cleared.add("idNumber");
    if (key === "pepDeclared") cleared.add("pepDetails");
    setErrors((previous) => {
      if (![...cleared].some((name) => name in previous)) return previous;
      const next = { ...previous };
      for (const name of cleared) delete next[name];
      return next;
    });
  }

  function handleIdTypeChange(value: string | null) {
    if (!isIdType(value)) return;
    update("idType", value);
    documents.keepOnly(getKycDocumentSlots(1, value));
  }

  const identityInput = () => ({
    legalName: values.legalName,
    idType: values.idType,
    idNumber: values.idNumber,
    phoneNumber,
    residenceCountry: values.residenceCountry,
  });
  const moneyInput = () => ({
    campaignPurpose: values.campaignPurpose,
    expectedAmountKes: parseAmount(values.expectedAmount),
    expectedTimeline: values.expectedTimeline || undefined,
    pepDeclared: values.pepDeclared ?? undefined,
    pepDetails: values.pepDeclared ? values.pepDetails : undefined,
    prohibitedActivitiesAcknowledged: values.acknowledged || undefined,
  });

  // What is wrong with a step's answers, by field. Empty if nothing is.
  function check(which: 0 | 1): Record<string, string> {
    const result =
      which === 0
        ? kycIdentityDetailsSchema.safeParse(identityInput())
        : kycMoneyDetailsSchema.safeParse(moneyInput());
    return result.success ? {} : fieldErrors(result.error.issues);
  }

  function goTo(next: number, focus?: string) {
    focusAfterStep.current = focus ?? null;
    setStep(next);
  }

  function showProblems(
    found: Record<string, string>,
    order: readonly string[],
    on: number,
  ) {
    setErrors(found);
    const first = firstWithError(found, order);
    if (step === on) {
      if (first) focusField(first);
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
        showProblems(found, step === 0 ? IDENTITY_FIELDS : MONEY_FIELDS, step);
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
    const identityProblems = check(0);
    if (Object.keys(identityProblems).length > 0) {
      showProblems(identityProblems, IDENTITY_FIELDS, 0);
      return;
    }
    const moneyProblems = check(1);
    if (Object.keys(moneyProblems).length > 0) {
      showProblems(moneyProblems, MONEY_FIELDS, 1);
      return;
    }
    const parsed = kycTier1DetailsSchema.safeParse({
      ...identityInput(),
      ...moneyInput(),
    });
    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ??
          "Please check your details and try again.",
      );
      return;
    }

    const empty = documents.findMissing();
    if (empty.length > 0) {
      setFormError(
        `Add the required documents: ${empty.map((slot) => slot.label).join(", ")}.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await submitKyc({
        ...parsed.data,
        documents: await documents.uploadAll(),
      });
      setSent(true);
      toast.success("Sent for review", {
        description: "We'll let you know here once it has been checked.",
      });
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

  const amount = parseAmount(values.expectedAmount);
  const amountIsUsable = Number.isFinite(amount) && amount > 0;

  const normalizedPhone = normalizeKenyanMobile(phoneNumber);
  const normalizedId = normalizeIdNumber(values.idNumber);
  const summary = [
    {
      title: "About you",
      onEdit: () => changeStep(0),
      rows: [
        { label: "Full name", value: values.legalName.trim() },
        {
          label: KYC_ID_TYPE_LABELS[values.idType],
          value: normalizedId,
        },
        { label: "Mobile number", value: normalizedPhone ?? phoneNumber },
        {
          label: "Where you live",
          value: countryName(values.residenceCountry),
        },
      ],
    },
    {
      title: "About the money",
      onEdit: () => changeStep(1),
      rows: [
        { label: "What it is for", value: values.campaignPurpose.trim() },
        {
          label: "You expect to raise",
          value: amountIsUsable
            ? `${formatKes(amount)}${
                values.expectedTimeline
                  ? `, ${EXPECTED_TIMELINE_LABELS[values.expectedTimeline].toLowerCase()}`
                  : ""
              }`
            : "",
        },
        {
          label: "Public position",
          value: values.pepDeclared ? `Yes: ${values.pepDetails.trim()}` : "No",
        },
      ],
    },
  ];

  const info = TIER1_STEPS[step];

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-8">
      <div className="space-y-4">
        <p className="text-sm font-medium text-primary">
          Level 1: confirm who you are
        </p>
        <StepProgress current={step + 1} total={TIER1_STEPS.length} />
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
              id="kyc-legalName"
              label="Full name"
              error={errors.legalName}
            >
              <Input
                id="kyc-legalName"
                value={values.legalName}
                onChange={(event) => update("legalName", event.target.value)}
                autoComplete="name"
                aria-invalid={!!errors.legalName}
                aria-describedby={describedBy(
                  "kyc-legalName",
                  errors.legalName,
                )}
                className={INPUT_CLASS}
              />
            </KycField>

            <fieldset className="min-w-0 space-y-3">
              <legend className="text-sm font-medium">Type of ID</legend>
              <RadioGroup
                value={values.idType}
                onValueChange={handleIdTypeChange}
                className="grid gap-3 sm:grid-cols-2"
              >
                {KYC_ID_TYPES.map((type) => (
                  <label key={type} className={CHOICE_CARD_CLASS}>
                    <RadioGroupItem value={type} />
                    {KYC_ID_TYPE_LABELS[type]}
                  </label>
                ))}
              </RadioGroup>
            </fieldset>

            <KycField
              id="kyc-idNumber"
              label={
                values.idType === "PASSPORT" ? "Passport number" : "ID number"
              }
              error={errors.idNumber}
            >
              <Input
                id="kyc-idNumber"
                value={values.idNumber}
                onChange={(event) => update("idNumber", event.target.value)}
                inputMode={values.idType === "PASSPORT" ? "text" : "numeric"}
                autoComplete="off"
                aria-invalid={!!errors.idNumber}
                aria-describedby={describedBy("kyc-idNumber", errors.idNumber)}
                className={INPUT_CLASS}
              />
            </KycField>

            <KycField
              id="kyc-phoneNumber"
              label="Mobile number"
              error={errors.phoneNumber}
              hint={
                phoneFromAccount
                  ? "The number on your account. Change it if the one registered in your own name is a different one."
                  : "It must be registered in your own name."
              }
            >
              <Input
                id="kyc-phoneNumber"
                type="tel"
                value={phoneNumber}
                onChange={(event) => update("phoneNumber", event.target.value)}
                placeholder="0712 345 678"
                autoComplete="tel"
                aria-invalid={!!errors.phoneNumber}
                aria-describedby={describedBy(
                  "kyc-phoneNumber",
                  errors.phoneNumber,
                  "hint",
                )}
                className={INPUT_CLASS}
              />
            </KycField>

            <KycField
              id="kyc-residenceCountry"
              label="Where do you live?"
              error={errors.residenceCountry}
              hint={
                values.residenceCountry !== HOME_COUNTRY
                  ? "Fundraisers who live outside Kenya need an extra check by our compliance team, so it can take a little longer."
                  : undefined
              }
            >
              <Select
                items={countryItems}
                value={values.residenceCountry}
                onValueChange={(value) =>
                  value && update("residenceCountry", value)
                }
              >
                <SelectTrigger
                  id="kyc-residenceCountry"
                  className="h-11 w-full px-3.5"
                  aria-invalid={!!errors.residenceCountry}
                >
                  <SelectValue />
                </SelectTrigger>
                <SelectContent alignItemWithTrigger={false}>
                  {countries.map((country) => (
                    <SelectItem key={country.code} value={country.code}>
                      {country.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </KycField>
          </>
        )}

        {step === 1 && (
          <>
            <KycField
              id="kyc-campaignPurpose"
              label="What is the money for?"
              error={errors.campaignPurpose}
              aside={`${values.campaignPurpose.length}/500`}
            >
              <Textarea
                id="kyc-campaignPurpose"
                value={values.campaignPurpose}
                onChange={(event) =>
                  update("campaignPurpose", event.target.value)
                }
                placeholder="e.g. Hospital bills for my mother's surgery."
                className="min-h-28 px-3.5 py-3"
                maxLength={500}
                aria-invalid={!!errors.campaignPurpose}
                aria-describedby={describedBy(
                  "kyc-campaignPurpose",
                  errors.campaignPurpose,
                )}
              />
            </KycField>

            <div className="grid gap-6 sm:grid-cols-2">
              <KycField
                id="kyc-expectedAmountKes"
                label="How much do you expect to raise?"
                error={errors.expectedAmountKes}
              >
                <div className="relative">
                  <span
                    aria-hidden
                    className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm text-foreground/70"
                  >
                    KES
                  </span>
                  <Input
                    id="kyc-expectedAmountKes"
                    value={values.expectedAmount}
                    onChange={(event) =>
                      update("expectedAmount", event.target.value)
                    }
                    onBlur={() => {
                      // 50000 becomes 50,000 once they leave the box.
                      if (Number.isInteger(amount) && amount > 0) {
                        update("expectedAmount", groupDigits(amount));
                      }
                    }}
                    inputMode="numeric"
                    placeholder="50,000"
                    autoComplete="off"
                    aria-invalid={!!errors.expectedAmountKes}
                    aria-describedby={describedBy(
                      "kyc-expectedAmountKes",
                      errors.expectedAmountKes,
                      "hint",
                    )}
                    className={cn(INPUT_CLASS, "pl-14")}
                  />
                </div>
              </KycField>

              <KycField
                id="kyc-expectedTimeline"
                label="Over how long?"
                error={errors.expectedTimeline}
              >
                <Select
                  items={TIMELINE_ITEMS}
                  value={values.expectedTimeline || null}
                  onValueChange={(value) =>
                    isTimeline(value) && update("expectedTimeline", value)
                  }
                >
                  <SelectTrigger
                    id="kyc-expectedTimeline"
                    // "Choose" in the grey the select usually uses is just under
                    // the contrast minimum on the grey of the box.
                    className="h-11 w-full px-3.5 data-placeholder:text-foreground/70"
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

            {/* The first thing a person learns about what they say they will
                raise: which level it needs. An estimate is fine. */}
            <p
              id="kyc-expectedAmountKes-hint"
              className="-mt-2 flex gap-2 rounded-2xl bg-mint p-3 text-sm text-foreground/80"
            >
              <IconInfoCircle
                className="mt-0.5 size-4 shrink-0 text-primary"
                aria-hidden
              />
              <span>
                {amountIsUsable
                  ? amountHint(amount)
                  : "An estimate is fine. It doesn't limit your campaign, and we tell you here which level it needs."}
              </span>
            </p>

            <fieldset className="min-w-0 space-y-3">
              <legend className="text-sm font-medium text-pretty">
                Do you hold, or have you held, a senior public position, or are
                you a close relative or associate of someone who does?
              </legend>
              <p className="text-sm text-pretty text-muted-foreground">
                For example a minister, MP, county governor or assembly member,
                a senior judge, military or police chief, a senior official of a
                state corporation, or a political party leader, in Kenya or
                abroad. Answering yes doesn&apos;t stop you fundraising. It just
                means our compliance officer approves your account.
              </p>
              <RadioGroup
                id="kyc-pepDeclared"
                value={
                  values.pepDeclared === null
                    ? ""
                    : values.pepDeclared
                      ? "yes"
                      : "no"
                }
                onValueChange={(value) =>
                  update("pepDeclared", value === "yes")
                }
                aria-invalid={!!errors.pepDeclared}
                aria-describedby={describedBy(
                  "kyc-pepDeclared",
                  errors.pepDeclared,
                )}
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
                  id="kyc-pepDeclared-error"
                  role="alert"
                  className="text-sm text-destructive"
                >
                  {errors.pepDeclared}
                </p>
              )}
            </fieldset>

            {values.pepDeclared && (
              <KycField
                id="kyc-pepDetails"
                label="Who is it, and what is their role?"
                error={errors.pepDetails}
                aside={`${values.pepDetails.length}/500`}
              >
                <Textarea
                  id="kyc-pepDetails"
                  value={values.pepDetails}
                  onChange={(event) => update("pepDetails", event.target.value)}
                  placeholder="e.g. Me: member of the county assembly, 2022 to now. Or: my uncle, a senior judge."
                  className="min-h-24 px-3.5 py-3"
                  maxLength={500}
                  aria-invalid={!!errors.pepDetails}
                  aria-describedby={describedBy(
                    "kyc-pepDetails",
                    errors.pepDetails,
                  )}
                />
              </KycField>
            )}

            <div className="space-y-2">
              <label className={cn(CHOICE_CARD_CLASS, "items-start")}>
                <Checkbox
                  id="kyc-prohibitedActivitiesAcknowledged"
                  checked={values.acknowledged}
                  onCheckedChange={(checked) =>
                    update("acknowledged", checked === true)
                  }
                  aria-invalid={!!errors.prohibitedActivitiesAcknowledged}
                  className="mt-0.5"
                />
                <span className="leading-snug text-pretty">
                  I confirm the money is not for violence, terrorism, hate,
                  human trafficking, illegal weapons or drugs, illegal gambling,
                  a pyramid or Ponzi scheme, or anything else unlawful.
                </span>
              </label>
              {errors.prohibitedActivitiesAcknowledged && (
                <p role="alert" className="text-sm text-destructive">
                  {errors.prohibitedActivitiesAcknowledged}
                </p>
              )}
            </div>
          </>
        )}

        {step === 2 && (
          <>
            <ReviewSummary groups={summary} />
            <DocumentsSection
              slots={slots}
              files={documents.files}
              missing={documents.missing}
              onChange={documents.change}
              disabled={submitting}
            />
          </>
        )}
      </fieldset>

      {formError && <AuthNotice tone="error">{formError}</AuthNotice>}

      <FormButtons
        canGoBack={step > 0}
        onBack={handleBack}
        submitting={submitting}
        last={step === LAST_STEP}
        sendLabel="Send for review"
      />
    </form>
  );
}

// Level 2: what the money is for, and where it goes.
export function Tier2Form({ legalName }: { legalName: string | null }) {
  const submitKyc = useMutation(api.kyc.submitKycTier2);

  const [kraPin, setKraPin] = React.useState("");
  const [pinError, setPinError] = React.useState<string | undefined>();
  const [formError, setFormError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [sent, setSent] = React.useState(false);

  const slots = React.useMemo(() => getKycDocumentSlots(2), []);
  const documents = useKycFiles(slots);

  useLeaveWarning((kraPin !== "" || documents.count > 0) && !sent);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const parsed = kycTier2DetailsSchema.safeParse({ kraPin });
    if (!parsed.success) {
      setPinError(
        parsed.error.issues[0]?.message ??
          "Please check your details and try again.",
      );
      focusField("kraPin");
      return;
    }

    const empty = documents.findMissing();
    if (empty.length > 0) {
      setFormError(
        `Add the required documents: ${empty.map((slot) => slot.label).join(", ")}.`,
      );
      return;
    }

    setSubmitting(true);
    try {
      await submitKyc({
        ...parsed.data,
        documents: await documents.uploadAll(),
      });
      setSent(true);
      toast.success("Sent for review", {
        description: "We'll let you know here once it has been checked.",
      });
    } catch (err) {
      const message = errorMessage(err);
      setFormError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate className="space-y-8">
      <div className="space-y-2">
        <p className="text-sm font-medium text-primary">
          Level 2: back up your campaign
        </p>
        <h2 className={STEP_TITLE_CLASS}>Your campaign and where it goes</h2>
        <p className="text-sm text-pretty text-muted-foreground">
          Show us what the money is for and where it should go. This lets us pay
          out up to {formatKes(tierPayoutLimitKes(2))}.
          {legalName &&
            ` The KRA PIN and payout account must be in the name on your ID: ${legalName}.`}
        </p>
      </div>

      <fieldset disabled={submitting} className="min-w-0 space-y-6">
        <legend className="sr-only">Your campaign and where it goes</legend>
        <KycField
          id="kyc-kraPin"
          label="KRA PIN"
          error={pinError}
          hint="Eleven characters: a letter, nine digits and a letter."
        >
          <Input
            id="kyc-kraPin"
            value={kraPin}
            onChange={(event) => {
              setKraPin(event.target.value);
              setPinError(undefined);
            }}
            onBlur={() =>
              setKraPin((pin) => (pin ? normalizeKraPin(pin) : pin))
            }
            placeholder="A123456789Z"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            aria-invalid={!!pinError}
            aria-describedby={describedBy("kyc-kraPin", pinError, "hint")}
            className={INPUT_CLASS}
          />
        </KycField>

        <DocumentsSection
          slots={slots}
          files={documents.files}
          missing={documents.missing}
          onChange={documents.change}
          disabled={submitting}
        />
      </fieldset>

      {formError && <AuthNotice tone="error">{formError}</AuthNotice>}

      <FormButtons
        canGoBack={false}
        onBack={() => {}}
        submitting={submitting}
        last
        sendLabel="Send for review"
      />
    </form>
  );
}
