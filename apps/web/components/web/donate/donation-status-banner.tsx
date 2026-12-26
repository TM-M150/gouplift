"use client";

import { useState, useEffect } from "react";
import { useQuery, useAction } from "convex/react";
import { api } from "@gouplift/backend/api";
import type { Id } from "@gouplift/backend/dataModel";
import { ShareFundraiser } from "@/components/web/fundraiser/share-fundraiser";
import { donationIdFromParam } from "@/lib/payment-providers";

const currencyFormatter = new Intl.NumberFormat("en-KE", {
  style: "currency",
  currency: "KES",
  maximumFractionDigits: 0,
});

interface DonationStatusBannerProps {
  donationId: string;
  // When given, a donor whose payment has gone through is asked to pass the
  // fundraiser on: the moment they are likeliest to.
  share?: { title: string; url: string };
}

// How Paystack is asked, while its payment is still waiting. The check on the
// server answers at most 10 times for one donation in 10 minutes, so this stays
// under that, and stops after about a minute: a donor who cancelled on
// Paystack's page is also back here with a payment that will never finish.
const PAYSTACK_FIRST_ASK_MS = 1_000;
const PAYSTACK_ASK_EVERY_MS = 6_000;
const PAYSTACK_MAX_ASKS = 9;

export function DonationStatusBanner({
  donationId: donationParam,
  share,
}: DonationStatusBannerProps) {
  const [dismissed, setDismissed] = useState(false);
  const [capturing, setCapturing] = useState(false);
  const [paystackGaveUp, setPaystackGaveUp] = useState(false);

  // Paystack can add its own words to the address after the id.
  const donationId = donationIdFromParam(donationParam);
  const looksLikeAnId = donationId !== null;

  const status = useQuery(
    api.donations.getDonationStatus,
    donationId ? { donationId: donationId as Id<"donations"> } : "skip",
  );

  const capturePayPalOrder = useAction(api.paypal.capturePayPalOrder);
  const confirmPaystackDonation = useAction(
    api.paystack.confirmPaystackDonation,
  );

  // A Paystack payment is recorded when Paystack's notification arrives, which
  // this page sees on its own. Asking as well covers a notification that is
  // late or never comes.
  const waitingOnPaystack =
    status?.status === "PENDING" && status.provider === "PAYSTACK";
  useEffect(() => {
    if (!waitingOnPaystack || !donationId) return;

    let cancelled = false;
    let asks = 0;
    let timer: ReturnType<typeof setTimeout>;

    async function ask() {
      asks += 1;
      try {
        await confirmPaystackDonation({
          donationId: donationId as Id<"donations">,
        });
      } catch (err) {
        console.error("Paystack check failed:", err);
      }
      if (cancelled) return;
      if (asks < PAYSTACK_MAX_ASKS) {
        timer = setTimeout(ask, PAYSTACK_ASK_EVERY_MS);
      } else {
        setPaystackGaveUp(true);
      }
    }

    timer = setTimeout(ask, PAYSTACK_FIRST_ASK_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [waitingOnPaystack, donationId, confirmPaystackDonation]);

  useEffect(() => {
    // Only a PayPal donation that is still pending, and not already being
    // captured, needs the capture call.
    if (
      !status ||
      status.status !== "PENDING" ||
      status.provider !== "PAYPAL" ||
      !status.checkoutRequestId ||
      capturing
    ) {
      return;
    }

    const orderId = status.checkoutRequestId;
    let cancelled = false;

    async function tryCapture() {
      setCapturing(true);
      try {
        await capturePayPalOrder({ orderId });
      } catch (err) {
        console.error("PayPal capture failed:", err);
      } finally {
        if (!cancelled) setCapturing(false);
      }
    }

    const timer = setTimeout(tryCapture, 800);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [status, capturing, capturePayPalOrder]);

  if (dismissed || !looksLikeAnId || status === null) {
    return null;
  }

  if (status === undefined) {
    return (
      <BannerShell tone="pending" onDismiss={() => setDismissed(true)}>
        Checking your payment status…
      </BannerShell>
    );
  }

  if (status.status === "PENDING") {
    return (
      <BannerShell tone="pending" onDismiss={() => setDismissed(true)}>
        {waitingOnPaystack && paystackGaveUp
          ? "We haven't received your payment yet. If you've paid, it will show here within a few minutes, with no need to refresh. If you didn't finish, you can donate again."
          : "Confirming your payment — this updates automatically, no need to refresh."}
      </BannerShell>
    );
  }

  if (status.status === "COMPLETED") {
    return (
      <BannerShell
        tone="success"
        onDismiss={() => setDismissed(true)}
        footer={
          share && (
            <div className="space-y-2">
              <p className="font-medium">
                Know someone who would want to help? Pass it on.
              </p>
              <ShareFundraiser
                layout="inline"
                title={share.title}
                url={share.url}
                className="sm:max-w-md"
              />
            </div>
          )
        }
      >
        Thank you! Your donation of{" "}
        {currencyFormatter.format(status.grossAmount)} has been received.
      </BannerShell>
    );
  }

  if (status.status === "REFUNDED") {
    return (
      <BannerShell tone="pending" onDismiss={() => setDismissed(true)}>
        Your donation of {currencyFormatter.format(status.grossAmount)} was
        refunded.
      </BannerShell>
    );
  }

  return (
    <BannerShell tone="error" onDismiss={() => setDismissed(true)}>
      {status.failureReason ??
        "Your payment didn't go through. Please try again."}
    </BannerShell>
  );
}

function BannerShell({
  tone,
  children,
  onDismiss,
  footer,
}: {
  tone: "pending" | "success" | "error";
  children: React.ReactNode;
  onDismiss: () => void;
  // Under the message, outside its paragraph.
  footer?: React.ReactNode;
}) {
  const toneClasses = {
    pending:
      "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200",
    success:
      "border-green-200 bg-green-50 text-green-900 dark:border-green-900 dark:bg-green-950 dark:text-green-200",
    error:
      "border-red-200 bg-red-50 text-red-900 dark:border-red-900 dark:bg-red-950 dark:text-red-200",
  }[tone];

  return (
    <div
      className={`mb-6 space-y-3 rounded-lg border p-4 text-sm ${toneClasses}`}
    >
      <div className="flex items-start justify-between gap-4">
        <p className="min-w-0 flex-1">{children}</p>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss"
          className="shrink-0 opacity-70 hover:opacity-100"
        >
          ✕
        </button>
      </div>
      {footer}
    </div>
  );
}
