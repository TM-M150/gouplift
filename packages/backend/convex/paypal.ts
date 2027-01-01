// packages/backend/convex/paypal.ts
import {
  action,
  httpAction,
  internalMutation,
  internalQuery,
  type ActionCtx,
} from "./_generated/server";
import { v } from "convex/values";
import { internal } from "./_generated/api";
import { Id } from "./_generated/dataModel";
import { authComponent } from "./auth";
import { getUsdToKesRate } from "./lib/fx";
import { PLATFORM_FEE_RATE } from "@gouplift/shared/constants/platform-fee";
import { resolveReturnOrigin } from "./lib/constants";
import { assertAcceptsDonations } from "./lib/donationGate";
import { legalAcceptance, requireLegalAcceptance } from "./lib/legal";
import {
  clientDonationSourceValidator,
  donationSourceValidator,
} from "./lib/donationSource";
import { creditCompletedDonation } from "./lib/fundraiserTotals";
import { recordCompletedDonation } from "./lib/payoutBalance";
import { describeError, recordAlert, reportProblem } from "./lib/systemAlerts";
import { normalizeDonorName } from "@gouplift/shared/donation-activity";

const PAYPAL_BASE_URL = "https://api-m.sandbox.paypal.com"; // Switch to https://api-m.paypal.com for production

interface PayPalOrderResponse {
  id: string;
  links: { rel: string; href: string }[];
}

async function getPayPalAccessToken(): Promise<string> {
  const clientId = process.env.PAYPAL_CLIENT_ID;
  const clientSecret = process.env.PAYPAL_CLIENT_SECRET;

  if (!clientId || !clientSecret) {
    throw new Error(
      "PayPal API credentials are not configured in Convex environment variables.",
    );
  }

  const credentials = btoa(`${clientId}:${clientSecret}`);

  const response = await fetch(`${PAYPAL_BASE_URL}/v1/oauth2/token`, {
    method: "POST",
    headers: {
      Authorization: `Basic ${credentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: "grant_type=client_credentials",
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to obtain PayPal OAuth token: ${errorText}`);
  }

  const data = (await response.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error("PayPal token response did not include access_token.");
  }
  return data.access_token;
}

export const createPendingPayPalDonation = internalMutation({
  args: {
    fundraiserId: v.id("fundraisers"),
    donorUserId: v.optional(v.id("users")),
    donorName: v.optional(v.string()),
    donorEmail: v.optional(v.string()),
    donorPhone: v.optional(v.string()),
    isAnonymous: v.boolean(),
    grossAmountKes: v.number(),
    platformFeeAmountKes: v.number(),
    netAmountKes: v.number(),
    platformFeeRate: v.number(),
    message: v.optional(v.string()),
    source: v.optional(donationSourceValidator),
    // Set by the checkout once it has checked the donor's tick; see
    // createPendingDonation.
    acceptedLegal: v.optional(v.boolean()),
  },
  returns: v.id("donations"),
  handler: async (ctx, args) => {
    // Refuse a missing or closed fundraiser here, in the transaction that
    // creates the donation, before anything is sent to PayPal.
    await assertAcceptsDonations(ctx, args.fundraiserId);

    return await ctx.db.insert("donations", {
      fundraiserId: args.fundraiserId,
      donorUserId: args.donorUserId,
      // Tidied, as in createPendingDonation.
      donorName: normalizeDonorName(args.donorName),
      donorEmail: args.donorEmail,
      donorPhone: args.donorPhone,
      isAnonymous: args.isAnonymous,
      grossAmount: args.grossAmountKes,
      platformFeeRate: args.platformFeeRate,
      platformFeeAmount: args.platformFeeAmountKes,
      netAmount: args.netAmountKes,
      message: args.message,
      source: args.source,
      ...(args.acceptedLegal === true ? legalAcceptance(Date.now()) : {}),
      currency: "KES",
      provider: "PAYPAL",
      paymentMethod: "PAYPAL",
      status: "PENDING",
      payoutStatus: "NOT_YET_PAYABLE",
      createdAt: Date.now(),
      updatedAt: Date.now(),
    });
  },
});

export const startPayPalCheckout = action({
  args: {
    fundraiserId: v.id("fundraisers"),
    // No donorUserId here on purpose: who the donor is comes from their
    // session below, never from an argument the caller could set to anyone.
    donorName: v.optional(v.string()),
    donorEmail: v.optional(v.string()),
    donorPhone: v.optional(v.string()),
    isAnonymous: v.boolean(),
    amountUsd: v.number(),
    message: v.optional(v.string()),
    // Ignored; see startDonationCheckout.
    shareAsTestimonial: v.optional(v.boolean()),
    origin: v.string(), // window.location.origin from the client
    // Attribution only. Omit for a normal GoUplift checkout.
    source: v.optional(clientDonationSourceValidator),
    // Ticked by the donor; see startDonationCheckout.
    acceptedLegal: v.optional(v.boolean()),
  },
  returns: v.object({
    checkoutUrl: v.string(),
    donationId: v.id("donations"),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{ checkoutUrl: string; donationId: Id<"donations"> }> => {
    requireLegalAcceptance(args.acceptedLegal);

    if (args.amountUsd <= 0) {
      throw new Error("Donation amount must be greater than 0.");
    }

    if (!args.donorEmail?.trim()) {
      throw new Error("Email is required.");
    }

    const emailKey = `donate:email:${args.donorEmail.toLowerCase().trim()}`;

    const limit = await ctx.runQuery(internal.lib.rateLimit.check, {
      key: emailKey,
    });

    if (!limit.allowed) {
      const minutes = Math.ceil((limit.retryAfterMs ?? 0) / 60_000);
      throw new Error(
        `Too many donation attempts. Please try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`,
      );
    }

    // Link the donation to the signed-in donor, if there is one — resolved
    // the same way startDonationCheckout does it. Guests donate with no user.
    const authUser = await authComponent.safeGetAuthUser(ctx);
    let donorUserId: Id<"users"> | undefined;
    if (authUser) {
      const user = await ctx.runQuery(internal.donations.getUserByAuthUserId, {
        authUserId: authUser._id,
      });
      donorUserId = user?._id;
    }

    const fxRate = await getUsdToKesRate(ctx);
    const grossAmountKes = Math.round(args.amountUsd * fxRate);
    const platformFeeAmountKes = Math.round(grossAmountKes * PLATFORM_FEE_RATE);
    const netAmountKes = grossAmountKes - platformFeeAmountKes;

    // Create the pending donation FIRST so there's a real donationId to
    // put in the return URL — same order startDonationCheckout uses.
    const donationId: Id<"donations"> = await ctx.runMutation(
      internal.paypal.createPendingPayPalDonation,
      {
        fundraiserId: args.fundraiserId,
        donorUserId,
        donorName: args.donorName,
        donorEmail: args.donorEmail,
        donorPhone: args.donorPhone,
        isAnonymous: args.isAnonymous,
        grossAmountKes,
        platformFeeAmountKes,
        netAmountKes,
        platformFeeRate: PLATFORM_FEE_RATE,
        message: args.message,
        source: args.source,
        acceptedLegal: true,
      },
    );

    const returnOrigin = resolveReturnOrigin(args.origin);
    const returnUrl = `${returnOrigin}/fundraiser/${args.fundraiserId}?donation=${donationId}`;

    const token = await getPayPalAccessToken();

    const orderPayload = {
      intent: "CAPTURE",
      purchase_units: [
        {
          amount: {
            currency_code: "USD",
            value: args.amountUsd.toFixed(2),
          },
          description: `Donation to Fundraiser ID: ${args.fundraiserId}`,
        },
      ],
      payment_source: {
        paypal: {
          experience_context: {
            return_url: returnUrl,
            cancel_url: returnUrl,
            user_action: "PAY_NOW",
          },
        },
      },
    };

    const response = await fetch(`${PAYPAL_BASE_URL}/v2/checkout/orders`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(orderPayload),
    });

    if (!response.ok) {
      const errorText = await response.text();
      await ctx.runMutation(internal.donations.markDonationFailed, {
        donationId,
        status: "FAILED",
        failureReason: `PayPal order creation failed (${response.status}): ${errorText}`,
      });
      throw new Error("Could not start PayPal checkout. Please try again.");
    }

    const orderData = await response.json();

    const links = orderData.links ?? [];

    const approveLinkObj = links.find(
      (link: PayPalOrderResponse["links"][number]) =>
        link.rel === "payer-action" || link.rel === "approve",
    );

    if (!approveLinkObj?.href) {
      console.error("No approval link found. Available links:", links);

      await ctx.runMutation(internal.donations.markDonationFailed, {
        donationId,
        status: "FAILED",
        failureReason: `PayPal response did not contain an approval link. Links: ${JSON.stringify(links)}`,
      });

      throw new Error("Could not start PayPal checkout. Please try again.");
    }

    // Attach PayPal's order ID
    await ctx.runMutation(internal.donations.attachProviderIds, {
      donationId,
      checkoutRequestId: orderData.id,
    });

    // Increment only on success
    await ctx.runMutation(internal.lib.rateLimit.increment, {
      key: emailKey,
    });

    return { checkoutUrl: approveLinkObj.href, donationId };
  },
});

export const getDonationByOrderId = internalQuery({
  args: {
    orderId: v.string(),
  },
  returns: v.union(
    v.object({
      _id: v.id("donations"),
      fundraiserId: v.id("fundraisers"),
      status: v.string(),
      netAmount: v.number(),
      grossAmount: v.number(),
    }),
    v.null(),
  ),
  handler: async (ctx, args) => {
    const donation = await ctx.db
      .query("donations")
      .withIndex("by_checkoutRequestId", (q) =>
        q.eq("checkoutRequestId", args.orderId),
      )
      .unique();

    if (!donation) return null;

    return {
      _id: donation._id,
      fundraiserId: donation.fundraiserId,
      status: donation.status,
      netAmount: donation.netAmount,
      grossAmount: donation.grossAmount,
    };
  },
});

export const completePayPalDonation = internalMutation({
  args: {
    donationId: v.id("donations"),
    paypalCaptureId: v.string(),
    paypalPayerId: v.optional(v.string()),
    paypalPayerEmail: v.optional(v.string()),
    rawPayload: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const donation = await ctx.db.get(args.donationId);
    if (!donation) {
      throw new Error("Donation not found");
    }

    // Idempotent. A refunded donation is finished too: a late or repeated
    // capture must not bring it back.
    if (donation.status === "COMPLETED" || donation.status === "REFUNDED") {
      return null;
    }

    await ctx.db.patch(args.donationId, {
      status: "COMPLETED",
      payoutStatus: "PENDING_PAYOUT",
      merchantRequestId: args.paypalCaptureId,
      providerTransactionCode: args.paypalCaptureId,
      // So a refund notification, which carries the capture id, can find it.
      paypalCaptureId: args.paypalCaptureId,
      providerPayload: args.rawPayload,
      completedAt: Date.now(),
      updatedAt: Date.now(),
    });

    await creditCompletedDonation(
      ctx,
      donation.fundraiserId,
      donation.grossAmount,
      Date.now(),
    );
    await recordCompletedDonation(ctx, args.donationId, Date.now());

    // See markDonationCompleted: scheduled so webhooks can't affect payment
    // recording, and skipped on a repeat callback by the guard above.
    await ctx.scheduler.runAfter(
      0,
      internal.webhookDelivery.enqueueDonationCompleted,
      { donationId: args.donationId },
    );

    // The donor's receipt: a separate, scheduled step, like the webhook.
    await ctx.scheduler.runAfter(0, internal.receipts.queueReceipt, {
      donationId: args.donationId,
    });

    // And the person running the fundraiser hears about it, the same way.
    await ctx.scheduler.runAfter(
      0,
      internal.notificationEmails.queueDonationReceived,
      { donationId: args.donationId },
    );

    return null;
  },
});

export const failPayPalDonation = internalMutation({
  args: {
    donationId: v.id("donations"),
    failureReason: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const donation = await ctx.db.get(args.donationId);
    if (!donation) {
      throw new Error(`Donation ${args.donationId} not found.`);
    }

    // Same guard as completePayPalDonation — a late/duplicate DENIED
    // webhook must never clobber a donation that already completed (or was
    // refunded since).
    if (donation.status === "COMPLETED" || donation.status === "REFUNDED") {
      return;
    }

    await ctx.db.patch(args.donationId, {
      status: "FAILED",
      failureReason: args.failureReason ?? "PayPal declined this payment.",
      updatedAt: Date.now(),
    });
  },
});

export const capturePayPalOrder = action({
  args: {
    orderId: v.string(),
  },
  returns: v.object({
    success: v.boolean(),
    donationId: v.optional(v.id("donations")),
    message: v.string(),
  }),
  handler: async (
    ctx,
    args,
  ): Promise<{
    success: boolean;
    donationId?: Id<"donations">;
    message: string;
  }> => {
    const accessToken = await getPayPalAccessToken();

    const response = await fetch(
      `${PAYPAL_BASE_URL}/v2/checkout/orders/${args.orderId}/capture`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({}),
      },
    );

    if (!response.ok) {
      const errorText = await response.text();
      console.error("PayPal capture failed:", errorText);
      return {
        success: false,
        message: `Capture failed: ${errorText}`,
      };
    }

    const captureData = await response.json();

    const isCompleted =
      captureData.status === "COMPLETED" ||
      captureData.purchase_units?.[0]?.payments?.captures?.[0]?.status ===
        "COMPLETED";

    if (!isCompleted) {
      return {
        success: false,
        message: `Order not completed. Status: ${captureData.status}`,
      };
    }

    const donation = await ctx.runQuery(internal.paypal.getDonationByOrderId, {
      orderId: args.orderId,
    });

    if (!donation) {
      return {
        success: false,
        message: "Donation record not found for this order",
      };
    }

    const captureId =
      captureData.purchase_units?.[0]?.payments?.captures?.[0]?.id ??
      captureData.id;

    await ctx.runMutation(internal.paypal.completePayPalDonation, {
      donationId: donation._id,
      paypalCaptureId: captureId,
      paypalPayerId: captureData.payer?.payer_id,
      paypalPayerEmail: captureData.payer?.email_address,
      rawPayload: JSON.stringify(captureData),
    });

    return {
      success: true,
      donationId: donation._id,
      message: "Payment captured successfully",
    };
  },
});

interface PayPalWebhookEvent {
  id: string;
  event_type: string;
  resource_type?: string;
  resource: {
    id: string; // capture ID for PAYMENT.CAPTURE.* events
    status?: string;
    supplementary_data?: {
      related_ids?: {
        order_id?: string;
      };
    };
    // Fallback paths some payloads use
    purchase_units?: Array<{
      payments?: {
        captures?: Array<{ id: string }>;
      };
    }>;
    // For ORDER events
    links?: Array<{ rel: string; href: string }>;
  };
  summary?: string;
}

// What came of checking a notification's signature. Told apart because they
// need different things from us: a stranger's request is nothing to act on, a
// missing setting or PayPal being unreachable is.
type WebhookCheck =
  | { kind: "valid" }
  | { kind: "not_configured" }
  | { kind: "rejected"; reason: string }
  | { kind: "unavailable"; reason: string };

async function verifyPayPalWebhook(
  headers: Headers,
  body: string,
): Promise<WebhookCheck> {
  const webhookId = process.env.PAYPAL_WEBHOOK_ID;
  if (!webhookId) {
    console.error("PAYPAL_WEBHOOK_ID is not set");
    return { kind: "not_configured" };
  }

  const transmissionId = headers.get("paypal-transmission-id");
  const transmissionTime = headers.get("paypal-transmission-time");
  const transmissionSig = headers.get("paypal-transmission-sig");
  const certUrl = headers.get("paypal-cert-url");
  const authAlgo = headers.get("paypal-auth-algo");

  if (
    !transmissionId ||
    !transmissionTime ||
    !transmissionSig ||
    !certUrl ||
    !authAlgo
  ) {
    return { kind: "rejected", reason: "It had no PayPal signature headers." };
  }

  let webhookEvent: unknown;
  try {
    webhookEvent = JSON.parse(body);
  } catch {
    return { kind: "rejected", reason: "Its body wasn't JSON." };
  }

  // Throws if we can't sign in to PayPal, which the caller reports.
  const token = await getPayPalAccessToken();

  const verifyResponse = await fetch(
    `${PAYPAL_BASE_URL}/v1/notifications/verify-webhook-signature`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        auth_algo: authAlgo,
        cert_url: certUrl,
        transmission_id: transmissionId,
        transmission_sig: transmissionSig,
        transmission_time: transmissionTime,
        webhook_id: webhookId,
        webhook_event: webhookEvent,
      }),
    },
  );

  if (!verifyResponse.ok) {
    const err = await verifyResponse.text();
    console.error("PayPal webhook verification failed:", err);
    // PayPal being down, slow, or refusing our own sign-in is our problem. A
    // refusal of what was sent (a wrong webhook id, a bad certificate address)
    // is treated like a failed signature.
    const status = verifyResponse.status;
    return status >= 500 || status === 401 || status === 403 || status === 429
      ? {
          kind: "unavailable",
          reason: `PayPal's signature check answered HTTP ${status}.`,
        }
      : {
          kind: "rejected",
          reason: `PayPal's signature check refused it (HTTP ${status}).`,
        };
  }

  const result = (await verifyResponse.json()) as {
    verification_status?: string;
  };
  return result.verification_status === "SUCCESS"
    ? { kind: "valid" }
    : { kind: "rejected", reason: "PayPal said the signature isn't valid." };
}

interface PayPalSaleResource {
  id: string;
  billing_agreement_id?: string;
  amount?: {
    total?: string;
    currency?: string;
  };
}

export const paypalWebhook = httpAction(async (ctx, request) => {
  const body = await request.text();

  let check: WebhookCheck;
  try {
    check = await verifyPayPalWebhook(request.headers, body);
  } catch (error) {
    // Most likely we couldn't sign in to PayPal to check it.
    await reportProblem(ctx, {
      kind: "PAYPAL_WEBHOOK_FAILED",
      detail: `Could not check the signature: ${describeError(error)}`,
    });
    throw error;
  }
  if (check.kind !== "valid") {
    // Every one of these is answered the way it always was: PayPal sends the
    // real ones again, and a stranger gets nothing.
    await reportProblem(
      ctx,
      check.kind === "not_configured"
        ? { kind: "PAYPAL_NOT_CONFIGURED" }
        : check.kind === "unavailable"
          ? { kind: "PAYPAL_WEBHOOK_FAILED", detail: check.reason }
          : { kind: "PAYPAL_WEBHOOK_REJECTED", detail: check.reason },
    );
    return new Response("Invalid signature", { status: 401 });
  }

  let event: PayPalWebhookEvent;
  try {
    event = JSON.parse(body) as PayPalWebhookEvent;
  } catch {
    return new Response("Invalid JSON", { status: 400 });
  }

  // From here it is PayPal's notification. If we fail to handle it, record
  // that and still fail the same way as before, so PayPal sends it again.
  try {
    return await handlePayPalEvent(ctx, event);
  } catch (error) {
    await reportProblem(ctx, {
      kind: "PAYPAL_WEBHOOK_FAILED",
      reference: typeof event.id === "string" ? event.id : undefined,
      detail: `${event.event_type}: ${describeError(error)}`,
    });
    throw error;
  }
});

async function handlePayPalEvent(
  ctx: ActionCtx,
  event: PayPalWebhookEvent,
): Promise<Response> {
  const orderId =
    event.resource?.supplementary_data?.related_ids?.order_id ?? null;

  switch (event.event_type) {
    case "BILLING.SUBSCRIPTION.ACTIVATED": {
      const subscription = await ctx.runQuery(
        internal.paypal.getSubscriptionByPayPalId,
        {
          paypalSubscriptionId: event.resource.id,
        },
      );
      if (subscription) {
        await ctx.runMutation(internal.paypal.updateSubscriptionStatus, {
          subscriptionId: subscription._id,
          status: "ACTIVE",
        });
      }
      break;
    }

    case "BILLING.SUBSCRIPTION.SUSPENDED":
    case "BILLING.SUBSCRIPTION.CANCELLED":
    case "BILLING.SUBSCRIPTION.EXPIRED": {
      const status =
        event.event_type === "BILLING.SUBSCRIPTION.SUSPENDED"
          ? "SUSPENDED"
          : event.event_type === "BILLING.SUBSCRIPTION.CANCELLED"
            ? "CANCELLED"
            : "EXPIRED";
      const subscription = await ctx.runQuery(
        internal.paypal.getSubscriptionByPayPalId,
        {
          paypalSubscriptionId: event.resource.id,
        },
      );
      if (subscription) {
        await ctx.runMutation(internal.paypal.updateSubscriptionStatus, {
          subscriptionId: subscription._id,
          status,
        });
      }
      break;
    }

    case "PAYMENT.SALE.COMPLETED": {
      const resource = event.resource as PayPalSaleResource;
      const subscriptionId = resource?.billing_agreement_id;

      if (subscriptionId) {
        const rate = await getUsdToKesRate(ctx);
        await ctx.runMutation(internal.paypal.recordSubscriptionPayment, {
          paypalSubscriptionId: subscriptionId,
          paypalSaleId: resource.id,
          grossAmountUsd: Number(resource?.amount?.total ?? 0),
          exchangeRate: rate,
        });
      }
      break;
    }

    case "PAYMENT.CAPTURE.DENIED": {
      if (!orderId) {
        console.error("PayPal CAPTURE.DENIED missing order_id", event.resource);
        break;
      }
      const donation = await ctx.runQuery(
        internal.paypal.getDonationByOrderId,
        { orderId },
      );
      if (donation) {
        await ctx.runMutation(internal.paypal.failPayPalDonation, {
          donationId: donation._id,
        });
      }
      break;
    }

    // PayPal refunded the payment, or reversed it (a dispute or chargeback
    // that was lost). Either way the money is gone, so the donation comes out
    // of the fundraiser's balance and totals; see packages/backend/convex/refunds.ts.
    case "PAYMENT.CAPTURE.REFUNDED":
    case "PAYMENT.CAPTURE.REVERSED":
    case "PAYMENT.SALE.REFUNDED":
    case "PAYMENT.SALE.REVERSED": {
      const outcome = await ctx.runMutation(
        internal.refunds.applyPayPalRefund,
        {
          eventType: event.event_type,
          resource: event.resource,
        },
      );
      // An error makes PayPal send it again later: the refund can arrive
      // before the payment's own notification, and one that can't be matched
      // should show in PayPal's failed deliveries rather than vanish.
      if (outcome === "not_found") {
        await reportProblem(ctx, {
          kind: "PAYPAL_REFUND_UNMATCHED",
          reference: event.resource?.id,
          detail: `${event.event_type}, PayPal id ${event.resource?.id}.`,
        });
        return new Response("Donation not found", { status: 404 });
      }
      break;
    }

    default:
      // Acknowledge anything else so PayPal stops retrying.
      break;
  }

  return new Response("OK", { status: 200 });
}

export const getSubscriptionByPayPalId = internalQuery({
  args: { paypalSubscriptionId: v.string() },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("paypalSubscriptions")
      .withIndex("by_paypalSubscriptionId", (q) =>
        q.eq("paypalSubscriptionId", args.paypalSubscriptionId),
      )
      .unique();
  },
});

export const updateSubscriptionStatus = internalMutation({
  args: {
    subscriptionId: v.id("paypalSubscriptions"),
    status: v.union(
      v.literal("ACTIVE"),
      v.literal("SUSPENDED"),
      v.literal("CANCELLED"),
      v.literal("EXPIRED"),
    ),
  },
  handler: async (ctx, args) => {
    const now = Date.now();
    await ctx.db.patch(args.subscriptionId, {
      status: args.status,
      updatedAt: now,
      ...(args.status === "CANCELLED" || args.status === "EXPIRED"
        ? { cancelledAt: now }
        : {}),
    });
  },
});

export const recordSubscriptionPayment = internalMutation({
  args: {
    paypalSubscriptionId: v.string(),
    paypalSaleId: v.string(),
    grossAmountUsd: v.number(),
    exchangeRate: v.number(), // NEW — resolved by the caller, not fetched here
  },
  handler: async (ctx, args) => {
    const existing = await ctx.db
      .query("donations")
      .withIndex("by_paypalCaptureId", (q) =>
        q.eq("paypalCaptureId", args.paypalSaleId),
      )
      .first();
    if (existing) return;

    const subscription = await ctx.db
      .query("paypalSubscriptions")
      .withIndex("by_paypalSubscriptionId", (q) =>
        q.eq("paypalSubscriptionId", args.paypalSubscriptionId),
      )
      .unique();
    if (!subscription) {
      console.error(
        `No paypalSubscriptions row for ${args.paypalSubscriptionId}`,
      );
      // PayPal is told this went fine, so it won't send it again: the money
      // has moved and this is the only sign of it.
      await recordAlert(ctx, {
        kind: "PAYPAL_PAYMENT_UNMATCHED",
        reference: args.paypalSaleId,
        detail: `Sale ${args.paypalSaleId} for subscription ${args.paypalSubscriptionId}.`,
      });
      return;
    }

    // No getUsdToKesRate(ctx) call here anymore — mutations can't fetch.
    const grossAmountKes =
      Math.round(args.grossAmountUsd * args.exchangeRate * 100) / 100;
    const platformFeeAmount =
      Math.round(grossAmountKes * PLATFORM_FEE_RATE * 100) / 100;
    const netAmount =
      Math.round((grossAmountKes - platformFeeAmount) * 100) / 100;

    const now = Date.now();
    // This path creates the donation already completed (a recurring payment
    // arrives as one event), so the id is needed to tell webhooks about it.
    const donationId = await ctx.db.insert("donations", {
      fundraiserId: subscription.fundraiserId,
      donorUserId: subscription.donorUserId,
      donorName: subscription.donorName,
      donorEmail: subscription.donorEmail,
      isAnonymous: subscription.isAnonymous,
      grossAmount: grossAmountKes,
      currency: "KES",
      provider: "PAYPAL",
      originalCurrency: "USD",
      originalAmount: args.grossAmountUsd,
      exchangeRate: args.exchangeRate,
      message: subscription.message,
      platformFeeRate: PLATFORM_FEE_RATE,
      platformFeeAmount,
      netAmount,
      status: "COMPLETED",
      payoutStatus: "PENDING_PAYOUT",
      paymentMethod: "PAYPAL",
      paypalSubscriptionId: args.paypalSubscriptionId,
      paypalCaptureId: args.paypalSaleId,
      isSubscriptionPayment: true,
      completedAt: now,
      createdAt: now,
      updatedAt: now,
    });

    await creditCompletedDonation(
      ctx,
      subscription.fundraiserId,
      grossAmountKes,
      now,
    );
    await recordCompletedDonation(ctx, donationId, now);

    // The early return on an existing capture id above is what keeps a
    // repeated PayPal notification from queueing a second event.
    await ctx.scheduler.runAfter(
      0,
      internal.webhookDelivery.enqueueDonationCompleted,
      { donationId },
    );
    await ctx.scheduler.runAfter(0, internal.receipts.queueReceipt, {
      donationId,
    });

    // And the person running the fundraiser hears about it, the same way.
    await ctx.scheduler.runAfter(
      0,
      internal.notificationEmails.queueDonationReceived,
      { donationId },
    );
  },
});
