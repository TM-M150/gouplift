"use client";

import * as React from "react";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { api } from "@gouplift/backend/api";
import type { Id } from "@gouplift/backend/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { errorMessage } from "@/components/web/admin/utils";
import { AuthNotice } from "@/components/web/auth/auth-form-parts";
import { focusFieldElement } from "@/components/web/focus-field";
import {
  INPUT_CLASS,
  KycField,
  SELECT_CLASS,
  describedBy,
} from "@/components/web/kyc/kyc-parts";
import { useDocumentUpload } from "@/components/web/kyc/use-document-upload";
import { useLeaveWarning } from "@/components/web/kyc/use-leave-warning";
import { DocumentUploadSlot } from "@/components/web/organization/document-upload-slot";
import { fieldErrors, firstWithError } from "@/lib/kyc-form";
import {
  PAYOUT_HOLDERS,
  PAYOUT_HOLDER_LABELS,
  PAYOUT_METHODS,
  PAYOUT_METHOD_LABELS,
  PAYOUT_PROOF_SLOT,
  isVerifiedKycPhone,
  type PayoutHolder,
  type PayoutMethod,
} from "@gouplift/shared/payout-accounts";
import { payoutAccountDetailsSchema } from "@gouplift/shared/validations/payout-account";

interface AddAccountFormProps {
  /** Set to add an account for an organization the person owns. */
  organizationId?: Id<"organizations">;
  /** The mobile number already confirmed in the person's name, if any. */
  verifiedPhone: string | null;
  onDone: () => void;
  onCancel: () => void;
}

// Which box each rule is about, top to bottom, so the form can take the person
// to the first one that needs fixing.
const FIELD_IDS = {
  accountName: "payout-name",
  mpesaNumber: "payout-mpesa",
  bankName: "payout-bank",
  bankAccountNumber: "payout-bank-number",
  justification: "payout-justification",
  proof: "payout-proof",
} as const;
type FieldName = keyof typeof FIELD_IDS;
const FIELD_ORDER = Object.keys(FIELD_IDS) as FieldName[];

const MAX_JUSTIFICATION_LENGTH = 500;

function isMethod(value: string | null): value is PayoutMethod {
  return (
    value !== null && (PAYOUT_METHODS as readonly string[]).includes(value)
  );
}
function isHolder(value: string | null): value is PayoutHolder {
  return (
    value !== null && (PAYOUT_HOLDERS as readonly string[]).includes(value)
  );
}

export function AddAccountForm({
  organizationId,
  verifiedPhone,
  onDone,
  onCancel,
}: AddAccountFormProps) {
  const addAccount = useMutation(api.payoutAccounts.addPayoutAccount);
  const { upload, discard } = useDocumentUpload();
  const titleId = React.useId();

  const [method, setMethod] = React.useState<PayoutMethod>("MPESA");
  const [holder, setHolder] = React.useState<PayoutHolder>("OWN");
  const [accountName, setAccountName] = React.useState("");
  const [mpesaNumber, setMpesaNumber] = React.useState("");
  const [bankName, setBankName] = React.useState("");
  const [bankAccountNumber, setBankAccountNumber] = React.useState("");
  const [justification, setJustification] = React.useState("");
  const [proof, setProof] = React.useState<File[]>([]);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [proofMissing, setProofMissing] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  // The number already confirmed at Level 1 needs no proof or review.
  const isVerifiedNumber =
    !organizationId &&
    isVerifiedKycPhone({ method, holder, mpesaNumber }, verifiedPhone);

  // Nothing typed here is kept anywhere until it is sent.
  const dirty =
    accountName !== "" ||
    mpesaNumber !== "" ||
    bankName !== "" ||
    bankAccountNumber !== "" ||
    justification !== "" ||
    proof.length > 0 ||
    method !== "MPESA" ||
    holder !== "OWN";
  useLeaveWarning(dirty && !submitting);

  function changeProof(next: File[]) {
    discard(proof.filter((file) => !next.includes(file)));
    setProof(next);
    if (next.length > 0) setProofMissing(false);
  }

  // Typing in a box takes its message away; the rest stay until Send.
  function clearError(field: FieldName) {
    setErrors((current) => {
      if (!(field in current)) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  // The messages belong to the boxes on screen, and another choice shows
  // other boxes.
  function chooseMethod(next: PayoutMethod) {
    setMethod(next);
    setErrors({});
  }
  function chooseHolder(next: PayoutHolder) {
    setHolder(next);
    setErrors({});
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    setError(null);

    const parsed = payoutAccountDetailsSchema.safeParse({
      method,
      holder,
      accountName,
      mpesaNumber,
      bankName,
      bankAccountNumber,
      justification,
    });

    // Everything wrong is shown at once, each under its own box, and the
    // cursor goes to the first. Only when Send is pressed: a message that
    // appeared as a box was left would move the buttons from under the
    // pointer before the click landed.
    const found = parsed.success ? {} : fieldErrors(parsed.error.issues);
    const needsProof = !isVerifiedNumber && proof.length === 0;
    setErrors(found);
    setProofMissing(needsProof);
    const first = firstWithError(
      needsProof ? { ...found, proof: "" } : found,
      FIELD_ORDER,
    ) as FieldName | null;
    if (first) {
      focusFieldElement(FIELD_IDS[first]);
      return;
    }
    if (!parsed.success) {
      // A problem that belongs to no box on the screen.
      setError(
        parsed.error.issues[0]?.message ??
          "Please check your details and try again.",
      );
      return;
    }

    setSubmitting(true);
    try {
      const file = isVerifiedNumber ? undefined : proof[0];
      const result = await addAccount({
        organizationId,
        ...parsed.data,
        proof: file
          ? { storageId: await upload(file), fileName: file.name }
          : undefined,
      });
      toast.success(
        result.status === "VERIFIED"
          ? "Account added and verified"
          : "Account sent for review",
      );
      onDone();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      aria-labelledby={titleId}
      // A box of its own on a wider screen. On a phone it would take 32 pixels
      // of the width, so it is just a section under a line.
      className="space-y-5 rounded-xl border bg-muted/20 p-4 max-sm:rounded-none max-sm:border-0 max-sm:border-t max-sm:bg-transparent max-sm:p-0 max-sm:pt-5"
    >
      <fieldset disabled={submitting} className="min-w-0 space-y-5">
        <p id={titleId} className="text-base font-medium">
          Add a payout account
        </p>

        {/* One under the other: the second one's words are too long for half
            of the form. */}
        <div className="space-y-5">
          <KycField id="payout-method" label="How should money be sent?">
            <Select
              items={PAYOUT_METHOD_LABELS}
              value={method}
              onValueChange={(value) => isMethod(value) && chooseMethod(value)}
            >
              <SelectTrigger id="payout-method" className={SELECT_CLASS}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {PAYOUT_METHODS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {PAYOUT_METHOD_LABELS[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </KycField>
          <KycField id="payout-holder" label="Whose account is it?">
            <Select
              items={PAYOUT_HOLDER_LABELS}
              value={holder}
              onValueChange={(value) => isHolder(value) && chooseHolder(value)}
            >
              <SelectTrigger id="payout-holder" className={SELECT_CLASS}>
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {PAYOUT_HOLDERS.map((item) => (
                  <SelectItem key={item} value={item}>
                    {PAYOUT_HOLDER_LABELS[item]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </KycField>
        </div>

        <KycField
          id="payout-name"
          label="Name on the account"
          error={errors.accountName}
          hint="Exactly as it appears on the account."
        >
          <Input
            id="payout-name"
            value={accountName}
            onChange={(event) => {
              setAccountName(event.target.value);
              clearError("accountName");
            }}
            autoComplete="off"
            maxLength={100}
            aria-invalid={errors.accountName ? true : undefined}
            aria-describedby={describedBy(
              "payout-name",
              errors.accountName,
              "Exactly as it appears on the account.",
            )}
            className={INPUT_CLASS}
          />
        </KycField>

        {method === "MPESA" ? (
          <KycField
            id="payout-mpesa"
            label="M-Pesa number"
            error={errors.mpesaNumber}
          >
            <Input
              id="payout-mpesa"
              type="tel"
              inputMode="tel"
              value={mpesaNumber}
              onChange={(event) => {
                setMpesaNumber(event.target.value);
                clearError("mpesaNumber");
              }}
              placeholder="0712 345 678"
              autoComplete="off"
              maxLength={30}
              aria-invalid={errors.mpesaNumber ? true : undefined}
              aria-describedby={describedBy("payout-mpesa", errors.mpesaNumber)}
              className={INPUT_CLASS}
            />
          </KycField>
        ) : (
          <div className="grid gap-5 sm:grid-cols-2">
            <KycField id="payout-bank" label="Bank" error={errors.bankName}>
              <Input
                id="payout-bank"
                value={bankName}
                onChange={(event) => {
                  setBankName(event.target.value);
                  clearError("bankName");
                }}
                placeholder="Equity Bank"
                autoComplete="off"
                maxLength={60}
                aria-invalid={errors.bankName ? true : undefined}
                aria-describedby={describedBy("payout-bank", errors.bankName)}
                className={INPUT_CLASS}
              />
            </KycField>
            <KycField
              id="payout-bank-number"
              label="Account number"
              error={errors.bankAccountNumber}
              hint="6 to 20 digits. Spaces and dashes are fine."
            >
              <Input
                id="payout-bank-number"
                value={bankAccountNumber}
                onChange={(event) => {
                  setBankAccountNumber(event.target.value);
                  clearError("bankAccountNumber");
                }}
                inputMode="numeric"
                autoComplete="off"
                maxLength={40}
                aria-invalid={errors.bankAccountNumber ? true : undefined}
                aria-describedby={describedBy(
                  "payout-bank-number",
                  errors.bankAccountNumber,
                  "6 to 20 digits. Spaces and dashes are fine.",
                )}
                className={INPUT_CLASS}
              />
            </KycField>
          </div>
        )}

        {holder === "THIRD_PARTY" && (
          <KycField
            id="payout-justification"
            label="Why should the money go to this account?"
            error={errors.justification}
            aside={`${justification.length} / ${MAX_JUSTIFICATION_LENGTH}`}
          >
            <Textarea
              id="payout-justification"
              value={justification}
              onChange={(event) => {
                setJustification(event.target.value);
                clearError("justification");
              }}
              placeholder="e.g. This is the hospital's account for my father's surgery bill."
              maxLength={MAX_JUSTIFICATION_LENGTH}
              aria-invalid={errors.justification ? true : undefined}
              aria-describedby={describedBy(
                "payout-justification",
                errors.justification,
              )}
              className="min-h-24 px-3.5 py-3"
            />
          </KycField>
        )}

        {isVerifiedNumber ? (
          <p className="text-sm text-muted-foreground">
            This is the mobile number you verified, so it needs no proof and no
            extra review.
          </p>
        ) : (
          <div id="payout-proof">
            <DocumentUploadSlot
              slot={PAYOUT_PROOF_SLOT}
              files={proof}
              onChange={changeProof}
              disabled={submitting}
              invalid={proofMissing}
            />
          </div>
        )}

        {error && <AuthNotice tone="error">{error}</AuthNotice>}

        {/* Not pinned to the bottom of the screen like the longer forms: this
            sits inside a card that clips what overflows it. */}
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button
            type="submit"
            size="lg"
            disabled={submitting}
            className="h-11 sm:px-6"
          >
            {submitting
              ? "Saving…"
              : isVerifiedNumber
                ? "Add account"
                : "Send for review"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            onClick={onCancel}
            disabled={submitting}
            className="h-11"
          >
            Cancel
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
