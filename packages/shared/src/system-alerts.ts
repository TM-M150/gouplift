// What can go wrong behind the scenes (with payments, and with the jobs that
// run on a timer), and what to do about each. Shared by the backend (which
// records them) and the admin page (which shows them), so the words live in
// one place.
//
// An ERROR means money may have moved without the platform recording it, that
// payments can't be recorded at all, or that a job people depend on has
// stopped working: staff are emailed. A WARNING is something to look at, often
// someone probing an address or a job that can wait: it shows on the admin
// page and the Overview, and is not emailed.
//
// The JOB_ kinds are raised by packages/backend/convex/guardedJobs.ts when a job throws, and
// clear themselves when the job next finishes.

export const SYSTEM_ALERT_KINDS = [
  "SASAPAY_NOT_CONFIGURED",
  "SASAPAY_CALLBACK_REJECTED",
  "SASAPAY_CALLBACK_FAILED",
  "SASAPAY_PAYMENT_UNMATCHED",
  "PAYPAL_NOT_CONFIGURED",
  "PAYPAL_WEBHOOK_REJECTED",
  "PAYPAL_WEBHOOK_FAILED",
  "PAYPAL_PAYMENT_UNMATCHED",
  "PAYPAL_REFUND_UNMATCHED",
  "PAYSTACK_NOT_CONFIGURED",
  "PAYSTACK_TEST_KEY_ON_LIVE_SITE",
  "PAYSTACK_WEBHOOK_REJECTED",
  "PAYSTACK_WEBHOOK_FAILED",
  "PAYSTACK_PAYMENT_UNMATCHED",
  "PAYSTACK_DISPUTE",
  "PAYSTACK_REFUND_CHECK",
  "JOB_PAYSTACK_CHECK_FAILED",
  "JOB_EXPIRE_ENDED_FAILED",
  "JOB_PLATFORM_STATS_FAILED",
  "JOB_UPLOAD_SWEEP_FAILED",
  "JOB_ALERT_PRUNE_FAILED",
  "JOB_SETTLE_DONATION_FAILED",
  "STAFF_ROLE_CHANGED",
] as const;

export type SystemAlertKind = (typeof SYSTEM_ALERT_KINDS)[number];
export type SystemAlertSeverity = "ERROR" | "WARNING";

export const SYSTEM_ALERTS: Record<
  SystemAlertKind,
  { severity: SystemAlertSeverity; title: string; help: string }
> = {
  SASAPAY_NOT_CONFIGURED: {
    severity: "ERROR",
    title: "SasaPay payment notifications can't be accepted",
    help: "SASAPAY_CALLBACK_SECRET isn't set on this deployment, so every notification from SasaPay is turned away and donations stay pending. Set it with `npx convex env set SASAPAY_CALLBACK_SECRET <value>`, using the same value as the token in the callback address you gave SasaPay.",
  },
  SASAPAY_CALLBACK_REJECTED: {
    severity: "WARNING",
    title: "A SasaPay notification was turned away",
    help: "Its token was missing or wrong. One now and then is probably someone probing the address. If donors are paying and donations stay pending, the token in the callback address given to SasaPay doesn't match SASAPAY_CALLBACK_SECRET.",
  },
  SASAPAY_CALLBACK_FAILED: {
    severity: "ERROR",
    title: "A SasaPay payment notification failed to process",
    help: "It arrived but couldn't be recorded, so a donor may have paid while the donation stays pending. Find the donation from the details, and check it in the SasaPay dashboard. SasaPay may send it again.",
  },
  SASAPAY_PAYMENT_UNMATCHED: {
    severity: "ERROR",
    title: "SasaPay reported a payment we have no donation for",
    help: "SasaPay says a payment succeeded, but no donation has that checkout request. The donor has paid and nothing was recorded. Look the transaction up in the SasaPay dashboard, then record the donation by hand or refund it.",
  },
  PAYPAL_NOT_CONFIGURED: {
    severity: "ERROR",
    title: "PayPal notifications can't be checked",
    help: "PAYPAL_WEBHOOK_ID isn't set on this deployment, so every PayPal notification (refunds, disputes, recurring payments) is turned away. Set it with `npx convex env set PAYPAL_WEBHOOK_ID <id>`, using the ID of the webhook in the PayPal developer dashboard.",
  },
  PAYPAL_WEBHOOK_REJECTED: {
    severity: "WARNING",
    title: "A PayPal notification failed its signature check",
    help: "It didn't come from PayPal, or PAYPAL_WEBHOOK_ID belongs to a different webhook from the one PayPal is sending to. One now and then is probably someone probing the address. If real notifications keep failing, compare the ID in the PayPal dashboard with PAYPAL_WEBHOOK_ID.",
  },
  PAYPAL_WEBHOOK_FAILED: {
    severity: "ERROR",
    title: "A PayPal notification failed to process",
    help: "It couldn't be checked or recorded: PayPal's checking service may have been down, or something broke while recording it. PayPal sends it again for a few days, so read the details and fix the cause.",
  },
  PAYPAL_PAYMENT_UNMATCHED: {
    severity: "ERROR",
    title: "PayPal took a recurring payment we have no subscription for",
    help: "The money reached PayPal but no donation was recorded, because the subscription isn't in our records. Find the sale in the PayPal dashboard.",
  },
  PAYPAL_REFUND_UNMATCHED: {
    severity: "WARNING",
    title: "PayPal refunded or reversed a payment we can't find",
    help: "A refund or dispute for a payment that isn't in our records. A refund can arrive just before its payment's own notification, and PayPal sends it again, so this often clears itself. If it keeps coming back, find the payment in PayPal.",
  },
  PAYSTACK_NOT_CONFIGURED: {
    severity: "ERROR",
    title: "Paystack payments can't be started or checked",
    help: "PAYSTACK_SECRET_KEY isn't set on this deployment, or it isn't a secret key (it starts with sk_test_ or sk_live_; the public key, which starts with pk_, won't work). Until it is fixed, donors can't pay with Paystack and every Paystack notification is turned away. Set it with `npx convex env set PAYSTACK_SECRET_KEY <key>`, using the key from the Paystack dashboard (Settings, API Keys & Webhooks). Use the test key on a test deployment and the live key on the live one. If your Paystack dashboard shows a webhook signing secret (it starts with whsec_), you can also set PAYSTACK_WEBHOOK_SIGNING_SECRET; most accounts have none, and the key alone is enough.",
  },
  PAYSTACK_TEST_KEY_ON_LIVE_SITE: {
    severity: "ERROR",
    title: "The live site is trying to use a Paystack test key",
    help: "A donor tried to pay with Paystack on the live site, but this deployment's PAYSTACK_SECRET_KEY starts with sk_test_. Test payments succeed without any money moving, so GoUplift refuses them on the live site and the donor was told Paystack isn't available. On the live deployment set the sk_live_ key (npx convex env set PAYSTACK_SECRET_KEY, with the key from your Paystack dashboard in live mode), or hide Paystack from donors by setting NEXT_PUBLIC_PAYSTACK_ENABLED to false on Vercel and redeploying.",
  },
  PAYSTACK_WEBHOOK_REJECTED: {
    severity: "WARNING",
    title: "A Paystack notification failed its signature check",
    help: "It wasn't signed by Paystack, or PAYSTACK_SECRET_KEY is a different key from the one Paystack signs with (a test key on a live deployment, or the other way round). One now and then is probably someone probing the address. If real notifications keep failing, check which mode the key is in and that it matches the mode of the webhook address in the Paystack dashboard. If PAYSTACK_WEBHOOK_SIGNING_SECRET is set (it is optional), only Paystack's newer Paystack-Signature header is accepted, and it must be the signing secret of the same mode.",
  },
  PAYSTACK_WEBHOOK_FAILED: {
    severity: "ERROR",
    title: "A Paystack payment notification failed to process",
    help: "It was signed by Paystack but couldn't be checked or recorded, so a donor may have paid while the donation stays pending. Paystack sends it again for a while, so read the details and fix the cause. If it keeps failing, find the transaction in the Paystack dashboard.",
  },
  PAYSTACK_PAYMENT_UNMATCHED: {
    severity: "ERROR",
    title: "Paystack reported a payment we have no donation for",
    help: "Paystack says a payment succeeded, but no donation has that reference. The donor has paid and nothing was recorded. Look the transaction up in the Paystack dashboard, then record the donation by hand or refund it.",
  },
  PAYSTACK_DISPUTE: {
    severity: "ERROR",
    title: "A donor has disputed a Paystack card payment",
    help: "The donor's bank has challenged a card payment (a chargeback). Paystack allows only a short time to answer, so do it the same day: the deadline is on the dispute in the Paystack dashboard, and if it isn't answered in time Paystack accepts the dispute for you. Either way an accepted or lost dispute takes the full amount from your Paystack balance and gives it back to the donor. If the donation was genuine, answer it in the Paystack dashboard with evidence. Until it is settled the donation still counts here, so hold off approving that fundraiser's withdrawals. When Paystack settles a lost dispute, GoUplift takes the donation off the fundraiser by itself.",
  },
  PAYSTACK_REFUND_CHECK: {
    severity: "WARNING",
    title: "A Paystack refund or dispute needs a look",
    help: "Paystack told us about a refund or dispute that GoUplift didn't record by itself. The details say why: the refund failed or needs attention at Paystack; it isn't clearly for the whole payment (only whole refunds are recorded); the donation isn't found or never completed; or a dispute ended in a way we couldn't read. Find the transaction in the Paystack dashboard by its reference. If the donor was refunded in full, or a dispute was lost, record it on the Refunds page. A refund that failed returns the money to your Paystack balance, and the donation stays as it is. Mark this resolved once it is dealt with.",
  },
  JOB_PAYSTACK_CHECK_FAILED: {
    severity: "WARNING",
    title: "Checking waiting Paystack payments failed",
    help: "Every few minutes we ask Paystack about payments that are still waiting, in case its notification never arrived. This run couldn't ask (the details say why), so a donor who paid may still show as pending until a run works. Paystack's notifications are the main route and are unaffected. If the details say Paystack couldn't be reached it usually clears on its own; if they point to the key, see the Paystack setup alert. This alert clears itself once a run finishes.",
  },
  JOB_EXPIRE_ENDED_FAILED: {
    severity: "ERROR",
    title: "Closing ended fundraisers failed",
    help: "The hourly job that closes fundraisers past their end date threw an error, so ended fundraisers still show as Active. Donations still stop at the end date. Read the details and fix the cause. It tries again every hour, and this alert clears itself once a run finishes.",
  },
  JOB_PLATFORM_STATS_FAILED: {
    severity: "WARNING",
    title: "Refreshing the homepage numbers failed",
    help: "The totals on the homepage are stuck at their last values. It tries again every 30 minutes, and this alert clears itself once a run finishes. If it keeps failing, read the details, or try it yourself with `npx convex run platformStats:refresh`.",
  },
  JOB_UPLOAD_SWEEP_FAILED: {
    severity: "WARNING",
    title: "Deleting abandoned verification uploads failed",
    help: "Files uploaded for verification but never submitted aren't being deleted, so they are kept longer than the 24 hours intended. It tries again every 6 hours, and this alert clears itself once a run finishes.",
  },
  JOB_ALERT_PRUNE_FAILED: {
    severity: "WARNING",
    title: "Deleting old resolved alerts failed",
    help: "Resolved alerts older than 90 days aren't being cleared out. Nothing else is affected. It tries again every day, and this alert clears itself once a run finishes.",
  },
  JOB_SETTLE_DONATION_FAILED: {
    severity: "ERROR",
    title: "A PayPal donation didn't become withdrawable",
    help: 'A donation\'s waiting period ended, but moving it into the organizer\'s withdrawable balance failed, so their balance is missing it. Nothing tries it again. The reference is the donation\'s id: find its fundraiser, run `npx convex run payoutBalances:rebuildBalance \'{"fundraiserId":"<id>","dryRun":true}\'` to see what would change, then run it again without dryRun to fix it. Then resolve this alert.',
  },
  STAFF_ROLE_CHANGED: {
    severity: "WARNING",
    title: "A staff role was changed",
    help: "A moderator or admin role was given or taken away from the command line (the details say whose and what). If that was you, resolve this. If it wasn't, someone else can run commands on your Convex deployment: rotate its deploy keys and check who can open the dashboard. Every change is also kept for good in the staffRoleChanges table.",
  },
};

export const SYSTEM_ALERT_DETAIL_MAX_LENGTH = 500;

/** Not another email about the same problem for this long. */
export const SYSTEM_ALERT_EMAIL_COOLDOWN_MS = 60 * 60 * 1000;

/**
 * At most this many emails about one kind of problem in that time, however
 * many payments it touches. Each payment's problem is its own alert, but if
 * everything is failing, an inbox of fifty emails helps nobody.
 */
export const SYSTEM_ALERT_EMAILS_PER_KIND = 5;

/**
 * A problem that repeats faster than this is counted once. Callers can be
 * hit by anyone (a wrong token costs an attacker nothing), so a flood mustn't
 * become a flood of writes.
 */
export const SYSTEM_ALERT_THROTTLE_MS = 5_000;

/** Resolved alerts are kept this long, then deleted. */
export const SYSTEM_ALERT_KEEP_RESOLVED_MS = 90 * 24 * 60 * 60 * 1000;
