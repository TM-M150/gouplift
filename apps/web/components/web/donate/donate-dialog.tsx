"use client";

import * as React from "react";
import { useAction, useQuery } from "convex/react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { api } from "@gouplift/backend/api";
import type { Id } from "@gouplift/backend/dataModel";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ChevronDown } from "lucide-react";
import { LegalAgreementBox } from "@/components/web/legal/legal-agreement-box";
import { focusFieldElement } from "@/components/web/focus-field";
import { LEGAL_ACCEPT_REQUIRED_MESSAGE } from "@gouplift/shared/legal";
import {
  MAX_DONOR_NAME_LENGTH,
  publicDonorName,
} from "@gouplift/shared/donation-activity";
import {
  AMOUNT_PRESETS_KES,
  AMOUNT_PRESETS_USD,
} from "@gouplift/shared/donation-amounts";
import { paystackEnabled } from "@/lib/payment-providers";

// The longest message the box takes.
const MAX_MESSAGE_LENGTH = 300;

type Provider = "SASAPAY" | "PAYSTACK" | "PAYPAL";

// Paystack is offered next to SasaPay. On the live site it appears only once
// it has been turned on (see lib/payment-providers.ts).
const PAYSTACK_ENABLED = paystackEnabled({
  appEnv: process.env.NEXT_PUBLIC_APP_ENV,
  override: process.env.NEXT_PUBLIC_PAYSTACK_ENABLED,
});

/**
 * What joins a donate button to the dialog it opens. The dialog is drawn once
 * and any number of buttons can open it, so the donate buttons on a phone (the
 * one up by the title, the bar that follows the page, the one in the card)
 * all open the same form, with whatever the donor has typed so far.
 */
export type DonateHandle = DialogPrimitive.Handle<unknown>;

export function createDonateHandle(): DonateHandle {
  return DialogPrimitive.createHandle();
}

interface DonateDialogProps {
  fundraiserId: Id<"fundraisers">;
  handle: DonateHandle;
  // Where the donor came from, recorded on the donation. Leave out for a
  // normal visit to the fundraiser page.
  source?: "WEB" | "EMBED";
}

export function DonateDialog({
  fundraiserId,
  handle,
  source,
}: DonateDialogProps) {
  const startDonationCheckout = useAction(api.donations.startDonationCheckout);
  const startPaystackCheckout = useAction(api.paystack.startPaystackCheckout);
  const startPayPalCheckout = useAction(api.paypal.startPayPalCheckout);

  const [provider, setProvider] = React.useState<Provider>("SASAPAY");
  const [amount, setAmount] = React.useState<number | "">("");
  // Null until the donor types in the box, so that until then it shows the
  // name on their account, if they are signed in. They can change or clear it.
  const me = useQuery(api.users.getCurrentUser);
  const [typedName, setTypedName] = React.useState<string | null>(null);
  const donorName = typedName ?? me?.name ?? "";
  const [email, setEmail] = React.useState("");
  const [message, setMessage] = React.useState("");
  const [isAnonymous, setIsAnonymous] = React.useState(false);
  // Starts empty and is never filled in for the donor: the tick is theirs.
  const [acceptedLegal, setAcceptedLegal] = React.useState(false);
  const [legalError, setLegalError] = React.useState<string | null>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  function handleProviderChange(next: Provider) {
    setProvider(next);
    setAmount("");
    setError(null);
  }

  // How the gift will be named on the fundraiser. The name, message and
  // anonymous box are folded away on a phone, so this line says what they add
  // up to; a name filled in from the donor's account shows here too.
  const shownAs = publicDonorName({ isAnonymous, donorName });

  // SasaPay and Paystack both take shillings; PayPal takes dollars.
  const inShillings = provider !== "PAYPAL";
  const presets = inShillings ? AMOUNT_PRESETS_KES : AMOUNT_PRESETS_USD;
  const currencyLabel = inShillings ? "KES" : "USD";

  async function handleSubmit(event: React.SubmitEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    const grossAmount = Number(amount);
    if (!grossAmount || grossAmount <= 0) {
      setError("Enter an amount greater than 0.");
      return;
    }
    if (!email.trim()) {
      setError("Enter an email address for your receipt.");
      return;
    }
    if (!acceptedLegal) {
      setLegalError(LEGAL_ACCEPT_REQUIRED_MESSAGE);
      focusFieldElement("donate-legal");
      return;
    }

    setSubmitting(true);
    try {
      let checkoutUrl: string;

      if (provider === "SASAPAY" || provider === "PAYSTACK") {
        const start =
          provider === "PAYSTACK"
            ? startPaystackCheckout
            : startDonationCheckout;
        const result = await start({
          fundraiserId,
          grossAmount,
          donorName: donorName.trim() || undefined,
          donorEmail: email.trim(),
          message: message.trim() || undefined,
          isAnonymous,
          origin: window.location.origin,
          source,
          acceptedLegal: true,
        });
        checkoutUrl = result.checkoutUrl;
      } else {
        const result = await startPayPalCheckout({
          fundraiserId,
          amountUsd: grossAmount,
          donorName: donorName.trim() || undefined,
          donorEmail: email.trim(),
          message: message.trim() || undefined,
          isAnonymous,
          origin: window.location.origin,
          source,
          acceptedLegal: true,
        });
        checkoutUrl = result.checkoutUrl;
      }

      // Full navigation, not router.push — SasaPay's, Paystack's and PayPal's
      // hosted checkout pages are a different origin entirely.
      window.location.href = checkoutUrl;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Something went wrong. Please try again.",
      );
      setSubmitting(false);
    }
  }

  return (
    <Dialog handle={handle}>
      {/* On a phone it is a sheet from the bottom edge, where the thumb is,
          and it scrolls inside itself when the options make it taller than the
          screen. From a tablet up it is a box in the middle. */}
      <DialogContent
        className={cn(
          "max-sm:top-auto max-sm:bottom-0 max-sm:left-0 max-sm:max-h-[92dvh] max-sm:max-w-none max-sm:translate-x-0 max-sm:translate-y-0 max-sm:gap-5 max-sm:overflow-y-auto max-sm:rounded-b-none max-sm:pb-[max(1.5rem,env(safe-area-inset-bottom))]",
          "max-sm:data-open:slide-in-from-bottom max-sm:data-closed:slide-out-to-bottom",
          "sm:max-h-[calc(100dvh-2rem)] sm:max-w-sm sm:overflow-y-auto",
        )}
      >
        <DialogHeader>
          <DialogTitle className="text-xl font-semibold tracking-tight">
            Make a donation
          </DialogTitle>
          <DialogDescription>
            {provider === "SASAPAY"
              ? "Pay with M-Pesa, Airtel Money, your SasaPay wallet or a card. You'll be redirected to SasaPay to complete payment."
              : provider === "PAYSTACK"
                ? "Pay with M-Pesa, Airtel Money or a card. You'll be redirected to Paystack to complete payment."
                : "You'll be redirected to PayPal to complete payment."}
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={provider}
          onValueChange={(value) => handleProviderChange(value as Provider)}
        >
          <TabsList className="w-full group-data-horizontal/tabs:pointer-coarse:h-12 pointer-coarse:p-0.5">
            <TabsTrigger
              value="SASAPAY"
              className="flex-1 pointer-coarse:h-full"
            >
              {PAYSTACK_ENABLED ? "SasaPay" : "M-Pesa & card (KES)"}
            </TabsTrigger>
            {PAYSTACK_ENABLED && (
              <TabsTrigger
                value="PAYSTACK"
                className="flex-1 pointer-coarse:h-full"
              >
                Paystack
              </TabsTrigger>
            )}
            <TabsTrigger
              value="PAYPAL"
              className="flex-1 pointer-coarse:h-full"
            >
              PayPal (USD)
            </TabsTrigger>
          </TabsList>
        </Tabs>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="donate-amount">Amount ({currencyLabel})</Label>
            <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
              {presets.map((preset) => (
                <Button
                  key={preset}
                  type="button"
                  variant={amount === preset ? "default" : "outline"}
                  size="sm"
                  onClick={() => setAmount(preset)}
                >
                  {currencyLabel} {preset.toLocaleString()}
                </Button>
              ))}
            </div>
            {/* A number pad on a phone. The arrows and the scroll wheel are
                for nudging a value, which is not how anyone picks a gift. */}
            <Input
              id="donate-amount"
              type="number"
              inputMode="numeric"
              min={1}
              placeholder="Custom amount"
              className="[appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
              value={amount}
              onChange={(event) =>
                setAmount(event.target.value ? Number(event.target.value) : "")
              }
              onWheel={(event) => event.currentTarget.blur()}
              required
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="donate-email">Email (for your receipt)</Label>
            <Input
              id="donate-email"
              type="email"
              inputMode="email"
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              // The last box a donor must fill in, so the keyboard's Enter key
              // sends the form.
              enterKeyHint="go"
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              required
            />
            <p className="text-[0.8125rem] leading-snug text-muted-foreground">
              We will email your receipt. We may also email you when the
              organizer of this fundraiser posts an update; every one of those
              emails has an unsubscribe link.
            </p>
          </div>

          {/* Everything here is optional, so it starts folded: the amount and
              an email are all it takes to give. */}
          <details className="group rounded-lg border">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 rounded-lg p-3 outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 [&::-webkit-details-marker]:hidden">
              <span className="min-w-0">
                <span className="block truncate text-sm font-medium">
                  Shown as {shownAs}
                </span>
                <span className="block text-[0.8125rem] leading-snug text-muted-foreground">
                  {message.trim()
                    ? "Your message is included. Change your name, message or privacy."
                    : "Add your name or a message, or give anonymously."}
                </span>
              </span>
              <ChevronDown
                aria-hidden
                className="size-4 shrink-0 text-muted-foreground group-open:rotate-180 motion-safe:transition-transform"
              />
            </summary>

            <div className="space-y-4 border-t p-3">
              <div className="space-y-2">
                <Label htmlFor="donate-name">Your name (optional)</Label>
                <Input
                  id="donate-name"
                  type="text"
                  autoComplete="name"
                  autoCapitalize="words"
                  placeholder="e.g. Wanjiru Kamau"
                  value={donorName}
                  onChange={(event) => setTypedName(event.target.value)}
                  maxLength={MAX_DONOR_NAME_LENGTH}
                  disabled={isAnonymous}
                />
                <p className="text-[0.8125rem] leading-snug text-muted-foreground">
                  {isAnonymous
                    ? "Not shown, because you're giving anonymously."
                    : "Shown on the fundraiser with your gift, as your first name and the first letter of your last (Wanjiru K.). Leave it empty to show as “Someone”."}
                </p>
              </div>

              <div className="space-y-2">
                <Label htmlFor="donate-message">Message (optional)</Label>
                <Textarea
                  id="donate-message"
                  placeholder="Leave a message of support…"
                  value={message}
                  onChange={(event) => setMessage(event.target.value)}
                  maxLength={MAX_MESSAGE_LENGTH}
                />
              </div>

              <div className="flex items-start gap-3 rounded-lg border p-3">
                <Checkbox
                  id="donate-anonymous"
                  checked={isAnonymous}
                  onCheckedChange={(checked) =>
                    setIsAnonymous(checked === true)
                  }
                  className="mt-0.5"
                />
                <div className="space-y-1">
                  <Label htmlFor="donate-anonymous" className="leading-snug">
                    Give anonymously
                  </Label>
                  <p className="text-[0.8125rem] leading-snug text-muted-foreground">
                    Your name isn&apos;t shown with this gift. If all your gifts
                    to a fundraiser are anonymous, your comments on it show as
                    &ldquo;Anonymous donor&rdquo;, and organizations that are
                    told about donations aren&apos;t given your name or message.
                    We still keep your details for your receipt and for legal
                    checks.
                  </p>
                </div>
              </div>
            </div>
          </details>

          <LegalAgreementBox
            id="donate-legal"
            checked={acceptedLegal}
            onCheckedChange={(checked) => {
              setAcceptedLegal(checked);
              if (checked) setLegalError(null);
            }}
            error={legalError}
          />

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}

          <Button type="submit" className="w-full" disabled={submitting}>
            {submitting ? "Redirecting…" : "Continue to payment"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
