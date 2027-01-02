import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
import { PAYMENT_PROVIDERS } from "@gouplift/shared/payments";
import { SYSTEM_ALERT_KINDS } from "@gouplift/shared/system-alerts";
import { donationSourceValidator } from "./lib/donationSource";
import {
  kycDocumentTypeValidator,
  kycIdTypeValidator,
  kycRequestedTierValidator,
  kycReviewCheckValidator,
  kycSubmissionStatusValidator,
} from "./lib/kycValidators";
import {
  beneficialOwnerBasisValidator,
  organizationReviewCheckValidator,
} from "./lib/beneficialOwnerValidators";
import {
  documentTypeValidator,
  literalUnion,
  organizationTypeValidator,
} from "./lib/organizationValidators";
import { profileFieldValidator } from "./lib/profileFieldValidators";
import {
  payoutAccountReviewCheckValidator,
  payoutAccountStatusValidator,
  payoutHolderValidator,
  payoutMethodValidator,
  payoutVerifiedViaValidator,
} from "./lib/payoutAccountValidators";
import {
  eddReasonValidator,
  expectedTimelineValidator,
  pepOutcomeValidator,
  riskFactorsValidator,
  riskLevelValidator,
} from "./lib/riskValidators";
import {
  webhookDeliveryStatusValidator,
  webhookErrorValidator,
  webhookEventTypeValidator,
} from "./lib/webhookValidators";

export default defineSchema({
  users: defineTable({
    authUserId: v.string(), // Better Auth user.id
    username: v.optional(v.string()),
    email: v.string(), // unique
    phoneNumber: v.optional(v.string()),
    displayName: v.string(),
    bio: v.optional(v.string()),
    courses: v.optional(v.array(v.string())),
    image: v.optional(v.string()),
    imageStorageId: v.optional(v.id("_storage")),
    coverImage: v.optional(v.string()),
    location: v.optional(v.string()),
    website: v.optional(v.string()),
    dateOfBirth: v.optional(v.string()),
    role: v.union(
      v.literal("USER"),
      v.literal("MODERATOR"),
      v.literal("ADMIN"),
    ),
    isPrivate: v.boolean(),
    isVerified: v.boolean(),
    // Whether to email this person when donors comment on their fundraisers.
    // Unset means yes; only an explicit false turns it off.
    commentEmails: v.optional(v.boolean()),
    // The same for an email each time someone donates to their fundraisers (or
    // to one of the organizations they own). Unset means yes.
    donationEmails: v.optional(v.boolean()),
    // When the person last ticked the box agreeing to the Terms of Use and
    // Privacy Policy, and which version of them it was (LEGAL_VERSION in
    // packages/shared/src/legal.ts). Unset for accounts made before the box
    // existed and for Google sign-ins that never went through it.
    legalAcceptedAt: v.optional(v.number()),
    legalAcceptedVersion: v.optional(v.string()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_authUserId", ["authUserId"])
    .index("by_username", ["username"])
    .index("by_email", ["email"])
    .index("by_phoneNumber", ["phoneNumber"])
    // Finding the staff (admin:listStaff). Every user has an entry, but a
    // lookup for ADMIN or MODERATOR reads only the few who hold one. Adding it
    // makes Convex index the existing users once, which is quick while the table
    // is small; on a table of hundreds of thousands add it with `staged: true`.
    .index("by_role", ["role"])
    // Asks whether a stored file is somebody's profile photo, so an uploaded
    // file is never mistaken for a stray (lib/documentFiles.ts).
    .index("by_imageStorageId", ["imageStorageId"]),

  follows: defineTable({
    followerId: v.string(),
    followingId: v.string(),
  })
    .index("by_followerId", ["followerId"])
    .index("by_followingId", ["followingId"])
    .index("by_both", ["followerId", "followingId"]),

  fundraisers: defineTable({
    creatorId: v.id("users"),
    organizationId: v.optional(v.id("organizations")),
    beneficiaryType: v.union(
      v.literal("SELF"),
      v.literal("SOMEONE_ELSE"),
      v.literal("ORGANIZATION"),
    ),
    beneficiaryUserId: v.optional(v.id("users")),
    beneficiaryName: v.optional(v.string()),
    beneficiaryRelationship: v.optional(v.string()),
    organizationName: v.optional(v.string()),
    title: v.string(),
    tagline: v.optional(v.string()),
    story: v.string(),
    type: v.union(
      v.literal("MEDICAL"),
      v.literal("EDUCATION"),
      v.literal("EMERGENCY"),
      v.literal("MEMORIAL_FUNERAL"),
      v.literal("COMMUNITY_HARAMBEE"),
      v.literal("BUSINESS_STARTUP"),
      v.literal("SPORTS"),
      v.literal("CREATIVE_ARTS"),
      v.literal("ANIMAL_WELFARE"),
      v.literal("ENVIRONMENT"),
      v.literal("DISASTER_RELIEF"),
      v.literal("NONPROFIT"),
      v.literal("OTHER"),
    ),
    tags: v.optional(v.array(v.string())),
    coverImage: v.optional(v.string()),
    coverImageStorageId: v.optional(v.id("_storage")),
    goalAmount: v.number(),
    currency: v.union(v.literal("KES"), v.literal("USD")),
    amountRaised: v.number(),
    donorCount: v.number(),
    status: v.union(
      v.literal("DRAFT"),
      v.literal("PENDING_REVIEW"),
      v.literal("ACTIVE"),
      v.literal("PAUSED"),
      v.literal("COMPLETED"),
      v.literal("CANCELLED"),
      v.literal("REJECTED"),
      v.literal("EXPIRED"),
    ),
    isPrivate: v.boolean(),
    isVerified: v.boolean(),
    verifiedAt: v.optional(v.number()),
    verifiedBy: v.optional(v.string()),
    rejectionReason: v.optional(v.string()),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    publishedAt: v.optional(v.number()),
    closedAt: v.optional(v.number()),
    reportCount: v.optional(v.number()),
    isFlagged: v.optional(v.boolean()),
    country: v.optional(v.string()),
    location: v.optional(v.string()),
    viewCount: v.optional(v.number()),
    shareCount: v.optional(v.number()),
    commentsEnabled: v.optional(v.boolean()),
    updatesCount: v.optional(v.number()),
    // How many of its comments are PUBLISHED.
    commentsCount: v.optional(v.number()),
    // The organizer ticked the box agreeing to the Terms of Use and Privacy
    // Policy when starting this fundraiser: when, and which version. Missing on
    // fundraisers made before the box existed.
    legalAcceptedAt: v.optional(v.number()),
    legalVersion: v.optional(v.string()),
    // For a fundraiser for someone else: when the organizer confirmed they have
    // that person's consent (or their guardian's) to share their details.
    // Missing on fundraisers made before the box existed, and on ones that
    // aren't for another person.
    othersConsentAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_creatorId", ["creatorId"])
    .index("by_status", ["status"])
    .index("by_type", ["type"])
    .index("by_beneficiaryUserId", ["beneficiaryUserId"])
    .index("by_endDate", ["endDate"])
    // For the hourly sweep that expires fundraisers whose end date has passed.
    .index("by_status_and_endDate", ["status", "endDate"])
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_and_status_and_isPrivate", [
      "organizationId",
      "status",
      "isPrivate",
    ])
    // Same question for cover photos (lib/documentFiles.ts).
    .index("by_coverImageStorageId", ["coverImageStorageId"])
    .searchIndex("search_title", {
      searchField: "title",
      filterFields: ["status", "isPrivate"],
    }),

  donations: defineTable({
    fundraiserId: v.id("fundraisers"),
    donorUserId: v.optional(v.id("users")),
    donorName: v.optional(v.string()),
    donorEmail: v.optional(v.string()),
    donorPhone: v.optional(v.string()),
    isAnonymous: v.boolean(),
    grossAmount: v.number(), // stays the KES-equivalent — everything downstream (fundraiser totals, fees) keeps working unchanged
    currency: v.union(v.literal("KES")),

    // NEW — records what the donor actually paid, when it wasn't KES
    provider: v.optional(literalUnion(PAYMENT_PROVIDERS)),
    originalCurrency: v.optional(v.union(v.literal("KES"), v.literal("USD"))),
    originalAmount: v.optional(v.number()), // amount charged in originalCurrency
    exchangeRate: v.optional(v.number()), // USD->KES rate used at capture time

    message: v.optional(v.string()),
    // No longer set, and nothing reads it: a donation message used to be
    // offered as a testimonial with a tick-box on the donate form. Testimonials
    // are now written from the profile (see the testimonials table). Kept so
    // donations made before that still match the schema.
    shareAsTestimonial: v.optional(v.boolean()),

    // Where the donation was started. Missing on every donation made before
    // this field existed, and treated as "WEB".
    source: v.optional(donationSourceValidator),

    // The donor ticked the box agreeing to the Terms of Use and Privacy Policy
    // before paying: when, and which version. Missing on donations made before
    // the box existed.
    legalAcceptedAt: v.optional(v.number()),
    legalVersion: v.optional(v.string()),

    platformFeeRate: v.number(),
    platformFeeAmount: v.number(),
    netAmount: v.number(),
    gatewayFeeAmount: v.optional(v.number()),

    status: v.union(
      v.literal("PENDING"),
      v.literal("COMPLETED"),
      v.literal("FAILED"),
      v.literal("CANCELLED"),
      v.literal("REFUNDED"),
    ),
    payoutStatus: v.union(
      v.literal("NOT_YET_PAYABLE"),
      v.literal("PENDING_PAYOUT"),
      v.literal("PAID_OUT"),
    ),

    paymentMethod: v.optional(
      v.union(
        v.literal("SASAPAY_WALLET"),
        v.literal("MPESA"),
        v.literal("AIRTEL_MONEY"),
        v.literal("CARD"),
        v.literal("BANK"),
        v.literal("PAYPAL"), // NEW
      ),
    ),
    merchantRequestId: v.optional(v.string()),
    checkoutRequestId: v.optional(v.string()),
    providerTransactionCode: v.optional(v.string()),
    providerPayload: v.optional(v.string()),

    // NEW — PayPal's own correlation ids
    paypalOrderId: v.optional(v.string()),
    paypalCaptureId: v.optional(v.string()),
    paypalSubscriptionId: v.optional(v.string()),
    isSubscriptionPayment: v.optional(v.boolean()),

    // Paystack's ids. The reference is ours: we choose it when the checkout
    // starts and Paystack sends it back on every notification, so it is how a
    // notification finds its donation. The transaction id is Paystack's, kept
    // to match refunds and disputes to their records.
    paystackReference: v.optional(v.string()),
    paystackTransactionId: v.optional(v.string()),

    failureReason: v.optional(v.string()),
    // Set when the donation is refunded (see packages/backend/convex/lib/refunds.ts). The
    // reason is staff-facing: it is never sent to webhooks or shown publicly.
    refundedAt: v.optional(v.number()),
    refundReason: v.optional(v.string()),
    // Who recorded it: a staff member, or PayPal or Paystack telling us they
    // refunded or reversed the payment themselves. Staff-recorded ones are in
    // adminAuditLog.
    refundSource: v.optional(
      v.union(v.literal("STAFF"), v.literal("PAYPAL"), v.literal("PAYSTACK")),
    ),
    // The provider's id for the refund or reversal, kept to match it to their records.
    refundProviderId: v.optional(v.string()),

    completedAt: v.optional(v.number()),
    // When the money in this donation became withdrawable (see
    // fundraiserBalances). Mobile money is final, so it settles the moment it
    // completes; a PayPal payment can still be disputed, so it settles a few
    // days later. Empty means "not yet", or a donation from before this field.
    settledAt: v.optional(v.number()),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_fundraiserId", ["fundraiserId"])
    .index("by_fundraiserId_and_status", ["fundraiserId", "status"])
    .index("by_donorUserId", ["donorUserId"])
    // A person's completed donations, for the Impact tab.
    .index("by_donorUserId_and_status", ["donorUserId", "status"])
    // Whether a signed-in person has given to a fundraiser (who may comment).
    .index("by_donorUserId_and_fundraiserId", ["donorUserId", "fundraiserId"])
    .index("by_status", ["status"])
    .index("by_checkoutRequestId", ["checkoutRequestId"])
    .index("by_payoutStatus", ["payoutStatus"])
    .index("by_paypalOrderId", ["paypalOrderId"]) // NEW
    .index("by_paypalSubscriptionId", ["paypalSubscriptionId"])
    .index("by_paypalCaptureId", ["paypalCaptureId"])
    .index("by_paystackReference", ["paystackReference"])
    // The check that finds Paystack payments still waiting (paystack.ts).
    .index("by_provider_and_status_and_createdAt", [
      "provider",
      "status",
      "createdAt",
    ]),

  // One row per donation: the receipt email for it, and what became of it.
  // It holds no email address (the donation has it) and no message body.
  donationReceipts: defineTable({
    donationId: v.id("donations"),
    status: v.union(
      v.literal("PENDING"), // queued, not yet tried
      v.literal("RETRYING"), // tried, will try again at nextAttemptAt
      v.literal("SENT"),
      v.literal("FAILED"), // gave up; `receipts:requeueFailed` tries them again
      v.literal("SKIPPED"), // deliberately not sent, see skippedReason
    ),
    skippedReason: v.optional(
      v.union(
        v.literal("NO_EMAIL"),
        v.literal("INVALID_EMAIL"),
        v.literal("NOT_COMPLETED"),
      ),
    ),
    attempts: v.number(),
    // Goes up each time a failed receipt is queued again, so the retry isn't
    // mistaken by the email service for a repeat of the failed request.
    generation: v.number(),
    lastError: v.optional(v.string()),
    lastStatusCode: v.optional(v.number()),
    lastAttemptAt: v.optional(v.number()),
    nextAttemptAt: v.optional(v.number()),
    emailId: v.optional(v.string()), // Resend's id for the sent email
    sentAt: v.optional(v.number()),
    // For a donation made without signing in: the secret in the "Leave a
    // comment" link in the receipt. Whoever has the link may comment as this
    // donor, so it is random, goes only in that email, and is never logged.
    // Missing on receipts made before guest comments, and on signed-in donors'.
    commentToken: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_donationId", ["donationId"])
    .index("by_status", ["status"])
    .index("by_commentToken", ["commentToken"]),

  // An email telling someone how a review or a payout turned out (verification
  // approved or not, a payout approved, paid and so on). One row per email, made
  // in the same transaction as the decision, so a decision is never made without
  // the email being queued and an email is never queued for a decision that was
  // rolled back. Sent and retried the way receipts are. It holds no address and
  // no message: both are worked out when it is sent, from what is true then.
  notificationEmails: defineTable({
    recipientUserId: v.id("users"),
    kind: v.union(
      v.literal("KYC_APPROVED"),
      v.literal("KYC_REJECTED"),
      v.literal("ORGANIZATION_VERIFIED"),
      v.literal("ORGANIZATION_REJECTED"),
      v.literal("PAYOUT_ACCOUNT_VERIFIED"),
      v.literal("PAYOUT_ACCOUNT_REJECTED"),
      v.literal("PAYOUT_APPROVED"),
      v.literal("PAYOUT_REJECTED"),
      v.literal("PAYOUT_PAID"),
      v.literal("PAYOUT_FAILED"),
      v.literal("DONATION_RECEIVED"),
    ),
    // What it is about. Which of these is set depends on `kind`.
    kycSubmissionId: v.optional(v.id("kycSubmissions")),
    organizationId: v.optional(v.id("organizations")),
    payoutAccountId: v.optional(v.id("payoutAccounts")),
    payoutId: v.optional(v.id("payouts")),
    donationId: v.optional(v.id("donations")),
    status: v.union(
      v.literal("PENDING"), // queued, not yet tried
      v.literal("RETRYING"), // tried, will try again at nextAttemptAt
      v.literal("SENT"),
      v.literal("FAILED"), // gave up; `notificationEmails:requeueFailed` tries them again
      v.literal("SKIPPED"), // deliberately not sent, see skippedReason
    ),
    skippedReason: v.optional(
      v.union(
        v.literal("NO_EMAIL"),
        v.literal("INVALID_EMAIL"),
        // The thing it was about changed in the seconds since (a payout
        // approved and then rejected before the first email went), so what
        // it would say is no longer true.
        v.literal("NO_LONGER_APPLIES"),
        // They have turned this kind of email off in their profile.
        v.literal("OPTED_OUT"),
      ),
    ),
    attempts: v.number(),
    // Goes up each time a failed email is queued again, so the retry isn't
    // mistaken by the email service for a repeat of the failed request.
    generation: v.number(),
    lastError: v.optional(v.string()),
    lastStatusCode: v.optional(v.number()),
    lastAttemptAt: v.optional(v.number()),
    nextAttemptAt: v.optional(v.number()),
    emailId: v.optional(v.string()), // Resend's id for the sent email
    sentAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_status", ["status"])
    .index("by_recipientUserId", ["recipientUserId"])
    // So a donation is only ever announced once.
    .index("by_donationId", ["donationId"]),

  paypalSubscriptions: defineTable({
    fundraiserId: v.id("fundraisers"),
    donorUserId: v.optional(v.id("users")),
    donorEmail: v.optional(v.string()),
    donorName: v.optional(v.string()),
    isAnonymous: v.boolean(),
    message: v.optional(v.string()),

    paypalSubscriptionId: v.string(),
    paypalPlanId: v.string(),
    monthlyAmountUsd: v.number(),

    status: v.union(
      v.literal("PENDING"),
      v.literal("ACTIVE"),
      v.literal("SUSPENDED"),
      v.literal("CANCELLED"),
      v.literal("EXPIRED"),
    ),

    createdAt: v.number(),
    updatedAt: v.number(),
    cancelledAt: v.optional(v.number()),
  })
    .index("by_paypalSubscriptionId", ["paypalSubscriptionId"])
    .index("by_fundraiserId", ["fundraiserId"])
    .index("by_donorUserId", ["donorUserId"]),

  donationSubscriptions: defineTable({
    subscriptionId: v.string(), // PayPal Subscription ID
    planId: v.string(), // PayPal Plan ID
    status: v.union(
      v.literal("APPROVAL_PENDING"),
      v.literal("APPROVED"),
      v.literal("ACTIVE"),
      v.literal("SUSPENDED"),
      v.literal("CANCELLED"),
      v.literal("EXPIRED"),
    ),
    cadence: v.union(
      v.literal("MONTHLY"),
      v.literal("YEARLY"),
      v.literal("WEEKLY"),
    ),
    fundraiserId: v.id("fundraisers"),
    donorUserId: v.optional(v.id("users")),
    amount: v.number(),
    currency: v.union(v.literal("KES"), v.literal("USD")),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_subscriptionId", ["subscriptionId"])
    .index("by_fundraiserId", ["fundraiserId"])
    .index("by_donorUserId", ["donorUserId"])
    .index("by_status", ["status"]),

  sasapayTokens: defineTable({
    accessToken: v.string(),
    expiresAt: v.number(),
  }),

  organizations: defineTable({
    name: v.string(),
    slug: v.string(),
    description: v.optional(v.string()),
    logoUrl: v.optional(v.string()),
    logoStorageId: v.optional(v.id("_storage")),
    heroVideoUrl: v.optional(v.string()),
    heroImageUrl: v.optional(v.string()),
    heroImageStorageId: v.optional(v.id("_storage")),
    website: v.optional(v.string()),
    contactEmail: v.optional(v.string()),
    contactPhone: v.optional(v.string()),
    registrationNumber: v.optional(v.string()),
    // Optional so organizations created before document verification still validate.
    organizationType: v.optional(organizationTypeValidator),
    verificationStatus: v.union(
      v.literal("UNVERIFIED"),
      v.literal("PENDING_REVIEW"),
      v.literal("VERIFIED"),
      v.literal("REJECTED"),
    ),
    verificationSubmittedAt: v.optional(v.number()),
    rejectionReason: v.optional(v.string()),
    verifiedAt: v.optional(v.number()),
    verifiedBy: v.optional(v.string()),
    // What it declared when it applied (policy 5.7, 5.8, 7, 9). Organizations
    // created before these were asked have none. The owners it named are in
    // organizationBeneficialOwners.
    registeredCountry: v.optional(v.string()), // ISO 3166-1 alpha-2
    expectedAmountKes: v.optional(v.number()),
    expectedTimeline: v.optional(expectedTimelineValidator),
    pepDeclared: v.optional(v.boolean()),
    pepDetails: v.optional(v.string()),
    prohibitedActivitiesAcknowledged: v.optional(v.boolean()),
    // Set when a reviewer passes it to the MLRO. Never shown to the owner.
    escalatedAt: v.optional(v.number()),
    // What the reviewer confirmed before verifying.
    confirmedChecks: v.optional(v.array(organizationReviewCheckValidator)),
    // Set when a VERIFIED organization changes its website, logo or banner, to
    // the time of the first such change nobody on staff has looked at yet. Staff
    // clear it by checking the page (or by clearing something from it). It is
    // what the admin overview counts, so a verified page can't change quietly.
    profileNeedsLookAt: v.optional(v.number()),
    // Set when staff clear something from the public page: what was cleared and
    // why, for the owner to read on the profile page. Gone once they dismiss it
    // or save a change.
    profileNotice: v.optional(
      v.object({
        at: v.number(),
        fields: v.array(profileFieldValidator),
        reason: v.string(),
      }),
    ),
    // Taken off the public site while staff look into it (see
    // organizationSuspensions.ts). This flag does the hiding; the reason, who
    // and when are in organizationSuspensions. Separate from verificationStatus,
    // so lifting a suspension puts back exactly what was there.
    isSuspended: v.optional(v.boolean()),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  })
    .index("by_verificationStatus", ["verificationStatus"])
    .index("by_slug", ["slug"])
    // The pages that changed and haven't been looked at (admin overview).
    .index("by_profileNeedsLookAt", ["profileNeedsLookAt"])
    // To tell whether an uploaded file is already someone's logo or banner
    // (lib/documentFiles.ts isStorageAttached), so it is never swept away.
    .index("by_logoStorageId", ["logoStorageId"])
    .index("by_heroImageStorageId", ["heroImageStorageId"])
    .searchIndex("search_name", { searchField: "name" }),

  // Who owns or controls an organization (policy 5.4, 6): every natural person
  // with 10% or more or who otherwise controls it, or its senior managing
  // official where nobody does. Staff only: it holds ID numbers, so never
  // return a row to the organization or the public.
  organizationBeneficialOwners: defineTable({
    organizationId: v.id("organizations"),
    fullName: v.string(),
    idType: kycIdTypeValidator,
    idNumber: v.string(), // normalized: upper-case, no spaces
    basis: beneficialOwnerBasisValidator,
    ownershipPercent: v.optional(v.number()),
    role: v.optional(v.string()),
    residenceCountry: v.string(),
    pepDeclared: v.boolean(),
    addedBy: v.id("users"),
    createdAt: v.number(),
  }).index("by_organizationId", ["organizationId"]),

  // How risky an organization is, and what enhanced due diligence has been
  // done (policy 4.3, 7, 8). The organization's counterpart to
  // customerRiskProfiles: one row per organization, made when it is verified
  // and updated by the MLRO, with the inputs kept next to the result so the
  // rating can be worked out again (packages/shared/src/risk.ts). Staff only: never return it
  // to the organization (policy 12.3).
  organizationRiskProfiles: defineTable({
    organizationId: v.id("organizations"),

    // Inputs.
    residenceCountry: v.string(), // where it is registered
    expectedAmountKes: v.number(),
    pepOutcome: pepOutcomeValidator,
    behaviour: riskLevelValidator,
    complexStructure: v.boolean(),
    highRiskSector: v.boolean(),
    noOwnerIdentified: v.boolean(),
    mlroFlagged: v.boolean(),
    overrideRating: v.optional(riskLevelValidator),
    overrideReason: v.optional(v.string()),

    // Result.
    rating: riskLevelValidator,
    computedRating: riskLevelValidator,
    factors: riskFactorsValidator,
    eddReasons: v.array(eddReasonValidator),
    ratedAt: v.number(),
    ratedBy: v.id("users"),
    nextReviewDue: v.number(),

    // The enhanced due diligence record, once done. Cleared when a new reason
    // for it turns up, so it has to be done again.
    eddCompletedAt: v.optional(v.number()),
    eddCompletedBy: v.optional(v.id("users")),
    sourceOfFunds: v.optional(v.string()),
    sourceOfWealth: v.optional(v.string()),
    eddNote: v.optional(v.string()),
  }).index("by_organizationId", ["organizationId"]),

  // Verification files an organization uploads when it is created. One row per
  // file (a slot like OFFICIAL_IDS can hold several). Reviewed per document so
  // an admin can ask for a single file to be replaced.
  organizationDocuments: defineTable({
    organizationId: v.id("organizations"),
    documentType: documentTypeValidator,
    storageId: v.id("_storage"),
    fileName: v.string(),
    contentType: v.string(),
    size: v.number(),
    uploadedBy: v.id("users"),
    reviewStatus: v.union(
      v.literal("PENDING"),
      v.literal("APPROVED"),
      v.literal("REJECTED"),
    ),
    reviewNote: v.optional(v.string()),
    reviewedAt: v.optional(v.number()),
    reviewedBy: v.optional(v.id("users")),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_organizationId_and_documentType", [
      "organizationId",
      "documentType",
    ])
    .index("by_storageId", ["storageId"]),

  // Verification files someone has uploaded and registered but not yet
  // submitted. createOrganization claims (deletes) the rows for the files it
  // attaches; the sweep in documentUploads.ts deletes the rest, and their files,
  // once they are a day old. See documentUploads.ts for the whole lifecycle.
  pendingUploads: defineTable({
    storageId: v.id("_storage"),
    userId: v.id("users"),
  })
    .index("by_storageId", ["storageId"])
    .index("by_userId", ["userId"]),

  // What a person says about GoUplift: a star rating, a few words for the
  // homepage, and a private suggestion for our team. One per person, written
  // from their profile (source PROFILE). Anyone with an account can write one.
  // Nothing is shown until staff approve it, and the public list checks again
  // that the author still holds an approved identity verification, so an
  // approved testimonial from someone who isn't verified yet simply waits.
  // Changing the rating or the words sends it back to PENDING; the suggestion
  // is never shown, so changing only that doesn't. authorName and message are
  // snapshots, so a later change to the profile can't alter what staff approved.
  //
  // Older rows came from a donor offering their donation message (source
  // missing, or DONATION): they carry the donation and fundraiser, have no
  // rating or suggestion, and are no longer created. They are still shown, held
  // and withdrawn the same way, and also come down when their donation is
  // refunded.
  testimonials: defineTable({
    source: v.optional(v.union(v.literal("DONATION"), v.literal("PROFILE"))),
    donationId: v.optional(v.id("donations")),
    fundraiserId: v.optional(v.id("fundraisers")),
    authorUserId: v.id("users"),
    authorName: v.string(), // first name and last initial only
    message: v.string(),
    rating: v.optional(v.number()), // 1 to 5; always set for PROFILE
    recommendation: v.optional(v.string()), // private: staff only
    status: v.union(
      v.literal("PENDING"),
      v.literal("APPROVED"),
      v.literal("REJECTED"),
      v.literal("WITHDRAWN"),
    ),
    reviewedBy: v.optional(v.id("users")),
    reviewedAt: v.optional(v.number()),
    reviewNote: v.optional(v.string()), // the reason, when rejected
    approvedAt: v.optional(v.number()),
    // When the author last changed the rating or the words.
    editedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_donationId", ["donationId"])
    .index("by_status_and_createdAt", ["status", "createdAt"])
    .index("by_status_and_approvedAt", ["status", "approvedAt"])
    .index("by_authorUserId", ["authorUserId"])
    .index("by_authorUserId_and_source", ["authorUserId", "source"]),

  // A progress update the creator posts on their fundraiser, for donors to
  // read. Plain text only. PUBLISHED ones are shown; HIDDEN means staff took
  // it down (and can put it back); REMOVED means its author deleted it. The
  // fundraiser's `updatesCount` counts the PUBLISHED ones.
  fundraiserUpdates: defineTable({
    fundraiserId: v.id("fundraisers"),
    authorUserId: v.id("users"),
    body: v.string(),
    status: v.union(
      v.literal("PUBLISHED"),
      v.literal("HIDDEN"),
      v.literal("REMOVED"),
    ),
    editedAt: v.optional(v.number()),
    // Set while HIDDEN. The reason is for staff and the audit log: the author
    // is told it was hidden, never why.
    hiddenBy: v.optional(v.id("users")),
    hiddenAt: v.optional(v.number()),
    hiddenReason: v.optional(v.string()),
    // Set when the creator asked for donors to be emailed about this update
    // and it was allowed (see updateEmails.ts), with how many were queued.
    notifiedAt: v.optional(v.number()),
    emailQueuedCount: v.optional(v.number()),
    createdAt: v.number(),
  }).index("by_fundraiserId_and_status_and_createdAt", [
    "fundraiserId",
    "status",
    "createdAt",
  ]),

  // A comment a donor leaves on a fundraiser they gave to. Plain text. Only a
  // person with a completed donation to that fundraiser can post one (checked
  // when it is posted, not afterwards): signed in, or as a guest through the
  // private link in the receipt for a donation made without an account.
  // PUBLISHED ones are shown;
  // HIDDEN means the fundraiser's creator or staff took it down (hiddenBy says
  // which; staff can put back any, the creator only their own); REMOVED means
  // its author deleted it. The fundraiser's `commentsCount` counts the
  // PUBLISHED ones. authorName is a snapshot taken when it was posted.
  fundraiserComments: defineTable({
    fundraiserId: v.id("fundraisers"),
    // Missing for a comment left by a guest, who has no account: they got to it
    // through the private link in their receipt (donationReceipts.commentToken).
    authorUserId: v.optional(v.id("users")),
    // The completed donation that allowed the comment.
    donationId: v.id("donations"),
    authorName: v.string(), // first name and last initial, or "Anonymous donor"
    body: v.string(),
    status: v.union(
      v.literal("PUBLISHED"),
      v.literal("HIDDEN"),
      v.literal("REMOVED"),
    ),
    editedAt: v.optional(v.number()),
    // Set while HIDDEN. The reason is kept for staff and the audit log only.
    hiddenBy: v.optional(v.union(v.literal("CREATOR"), v.literal("STAFF"))),
    hiddenByUserId: v.optional(v.id("users")),
    hiddenAt: v.optional(v.number()),
    hiddenReason: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_fundraiserId_and_status_and_createdAt", [
      "fundraiserId",
      "status",
      "createdAt",
    ])
    // A guest's comments are found through the donation behind their link.
    .index("by_donationId", ["donationId"]),

  // Someone telling staff a comment shouldn't be there. One per person per
  // comment. OPEN ones are what staff work through; hiding the comment marks
  // them ACTIONED, and dismissing them marks them DISMISSED.
  fundraiserCommentReports: defineTable({
    commentId: v.id("fundraiserComments"),
    fundraiserId: v.id("fundraisers"),
    reporterUserId: v.id("users"),
    reason: v.union(
      v.literal("SPAM"),
      v.literal("ABUSIVE"),
      v.literal("OFF_PLATFORM_PAYMENT"),
      v.literal("PRIVATE_INFO"),
      v.literal("OTHER"),
    ),
    status: v.union(
      v.literal("OPEN"),
      v.literal("ACTIONED"),
      v.literal("DISMISSED"),
    ),
    resolvedBy: v.optional(v.id("users")),
    resolvedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_commentId_and_reporterUserId", ["commentId", "reporterUserId"])
    .index("by_commentId_and_status", ["commentId", "status"])
    .index("by_status_and_createdAt", ["status", "createdAt"]),

  // A signed-in person telling staff a fundraiser shouldn't be there (scam,
  // false story, asking for money away from GoUplift...). Staff only: it holds
  // who reported, which the fundraiser's creator is never told. A report
  // changes nothing by itself; staff decide (see fundraiserReports.ts).
  fundraiserReports: defineTable({
    fundraiserId: v.id("fundraisers"),
    reporterUserId: v.id("users"),
    reason: v.union(
      v.literal("SCAM"),
      v.literal("FALSE_STORY"),
      v.literal("OFF_PLATFORM_PAYMENT"),
      v.literal("STOLEN_IDENTITY"),
      v.literal("PROHIBITED"),
      v.literal("OTHER"),
    ),
    details: v.optional(v.string()),
    status: v.union(
      v.literal("OPEN"),
      // The fundraiser was suspended because of it.
      v.literal("ACTIONED"),
      // Staff looked and the fundraiser can stay.
      v.literal("DISMISSED"),
    ),
    resolvedBy: v.optional(v.id("users")),
    resolvedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    // One open report per person per fundraiser.
    .index("by_fundraiserId_and_reporterUserId_and_status", [
      "fundraiserId",
      "reporterUserId",
      "status",
    ])
    .index("by_fundraiserId_and_status", ["fundraiserId", "status"])
    .index("by_status_and_createdAt", ["status", "createdAt"]),

  // A signed-in person telling staff an organization's page shouldn't be there
  // (not who it says it is, a misleading logo or website, asking for money away
  // from GoUplift...). Staff only: it holds who reported, which the organization
  // is never told. A report changes nothing by itself; staff decide (see
  // organizationReports.ts).
  organizationReports: defineTable({
    organizationId: v.id("organizations"),
    reporterUserId: v.id("users"),
    reason: v.union(
      v.literal("NOT_REAL"),
      v.literal("MISLEADING_PAGE"),
      v.literal("OFF_PLATFORM_PAYMENT"),
      v.literal("IMPERSONATION"),
      v.literal("PROHIBITED"),
      v.literal("OTHER"),
    ),
    details: v.optional(v.string()),
    status: v.union(
      v.literal("OPEN"),
      // Staff did something about it (cleared part of the page, held payouts...).
      v.literal("ACTIONED"),
      // Staff looked and the organization can stay as it is.
      v.literal("DISMISSED"),
    ),
    resolvedBy: v.optional(v.id("users")),
    resolvedAt: v.optional(v.number()),
    // What staff did, for the record. Never shown to the organization.
    resolutionNote: v.optional(v.string()),
    createdAt: v.number(),
  })
    // One open report per person per organization.
    .index("by_organizationId_and_reporterUserId_and_status", [
      "organizationId",
      "reporterUserId",
      "status",
    ])
    .index("by_organizationId_and_status", ["organizationId", "status"])
    .index("by_status_and_createdAt", ["status", "createdAt"]),

  // A fundraiser taken off the public site while staff look into it. The
  // flag that does the hiding is fundraisers.isFlagged; this is why, who and
  // when. It is kept apart because public queries return the whole
  // fundraiser document and the reason is for the organizer and staff only.
  // A lifted suspension stays as history.
  fundraiserSuspensions: defineTable({
    fundraiserId: v.id("fundraisers"),
    status: v.union(v.literal("ACTIVE"), v.literal("LIFTED")),
    // Shown to the organizer, so written for them.
    reason: v.string(),
    placedBy: v.id("users"),
    placedAt: v.number(),
    liftedBy: v.optional(v.id("users")),
    liftedAt: v.optional(v.number()),
    liftNote: v.optional(v.string()),
    // Set when it was placed by suspending the fundraiser's organization, so
    // lifting that puts back these fundraisers and no others.
    organizationSuspensionId: v.optional(v.id("organizationSuspensions")),
  })
    .index("by_fundraiserId_and_status", ["fundraiserId", "status"])
    .index("by_status_and_placedAt", ["status", "placedAt"])
    .index("by_organizationSuspensionId_and_status", [
      "organizationSuspensionId",
      "status",
    ]),

  // An organization taken off the public site while staff look into it. The
  // flag that does the hiding is organizations.isSuspended; this is why, who
  // and when. A lifted suspension stays as history.
  organizationSuspensions: defineTable({
    organizationId: v.id("organizations"),
    status: v.union(v.literal("ACTIVE"), v.literal("LIFTED")),
    // Shown to the organization's team, so written for them.
    reason: v.string(),
    // Whether it also suspended the organization's fundraisers and held their
    // payouts. Those suspensions point back here (organizationSuspensionId).
    includedFundraisers: v.boolean(),
    placedBy: v.id("users"),
    placedAt: v.number(),
    liftedBy: v.optional(v.id("users")),
    liftedAt: v.optional(v.number()),
    liftNote: v.optional(v.string()),
  })
    .index("by_organizationId_and_status", ["organizationId", "status"])
    .index("by_status_and_placedAt", ["status", "placedAt"]),

  // One row per donor emailed about an update, the way donationReceipts is one
  // row per receipt. It keeps the donor's address (lower-case) so a donor who
  // gave twice is emailed once, and a random token for the unsubscribe link,
  // so no address ever appears in a URL. The row is kept after sending: a link
  // in an old email has to keep working.
  updateEmailDeliveries: defineTable({
    updateId: v.id("fundraiserUpdates"),
    fundraiserId: v.id("fundraisers"),
    email: v.string(),
    token: v.string(),
    status: v.union(
      v.literal("PENDING"), // queued, not yet tried
      v.literal("RETRYING"), // tried, will try again at nextAttemptAt
      v.literal("SENT"),
      v.literal("FAILED"), // gave up; `updateEmails:requeueFailed` tries again
      v.literal("SKIPPED"), // deliberately not sent, see skippedReason
    ),
    skippedReason: v.optional(
      v.union(
        v.literal("UPDATE_NOT_PUBLISHED"),
        v.literal("NOT_VISIBLE"),
        v.literal("OPTED_OUT"),
      ),
    ),
    attempts: v.number(),
    // Goes up each time a failed email is queued again, so the retry isn't
    // mistaken by the email service for a repeat of the failed request.
    generation: v.number(),
    lastError: v.optional(v.string()),
    lastStatusCode: v.optional(v.number()),
    lastAttemptAt: v.optional(v.number()),
    nextAttemptAt: v.optional(v.number()),
    emailId: v.optional(v.string()), // Resend's id for the sent email
    sentAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_updateId_and_email", ["updateId", "email"])
    .index("by_token", ["token"])
    .index("by_status", ["status"]),

  // Who has asked not to get update emails. A row with a fundraiser means that
  // fundraiser only; a row without one means every fundraiser.
  updateEmailOptOuts: defineTable({
    email: v.string(), // lower-case
    fundraiserId: v.optional(v.id("fundraisers")),
    createdAt: v.number(),
  }).index("by_email_and_fundraiserId", ["email", "fundraiserId"]),

  // Where each fundraiser is in sending its organizer comment emails (see
  // commentEmails.ts). One row per fundraiser, made by its first comment.
  commentEmailState: defineTable({
    fundraiserId: v.id("fundraisers"),
    // Comments made after this have not been emailed about yet.
    notifiedUpTo: v.number(),
    // When the last email was queued; the next waits a day after it.
    lastSentAt: v.optional(v.number()),
    // When the next email is due, while one is waiting to be made.
    pendingFor: v.optional(v.number()),
  }).index("by_fundraiserId", ["fundraiserId"]),

  // One email to an organizer about new comments on one fundraiser. Like a
  // receipt, it is sent by a scheduled step and tried again if it fails.
  commentEmailDeliveries: defineTable({
    fundraiserId: v.id("fundraisers"),
    recipientUserId: v.id("users"),
    // What the unsubscribe link carries. Unguessable, and all it can do is
    // stop these emails.
    token: v.string(),
    // How many new comments the email says, and whether there were more.
    count: v.number(),
    hasMore: v.boolean(),
    status: v.union(
      v.literal("PENDING"), // queued, not yet tried
      v.literal("RETRYING"), // tried, will try again at nextAttemptAt
      v.literal("SENT"),
      v.literal("FAILED"), // gave up; `commentEmails:requeueFailed` tries again
      v.literal("SKIPPED"), // deliberately not sent, see skippedReason
    ),
    skippedReason: v.optional(
      v.union(
        v.literal("NOT_VISIBLE"),
        v.literal("OPTED_OUT"),
        v.literal("NO_EMAIL"),
      ),
    ),
    attempts: v.number(),
    // Goes up each time a failed email is queued again, so the retry isn't
    // mistaken by the email service for a repeat of the failed request.
    generation: v.number(),
    lastError: v.optional(v.string()),
    lastStatusCode: v.optional(v.number()),
    lastAttemptAt: v.optional(v.number()),
    nextAttemptAt: v.optional(v.number()),
    emailId: v.optional(v.string()), // Resend's id for the sent email
    sentAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_token", ["token"])
    .index("by_status", ["status"]),

  // Who did what in the admin area. Written by every staff decision so a
  // verification (which later unlocks payouts) can always be traced. Also
  // written when an organization's own owner or admin changes its public page
  // (ORGANIZATION_PROFILE_UPDATED), so a reviewer can see what changed after it
  // was verified; and when staff clear something from that page
  // (ORGANIZATION_PROFILE_CLEARED) or mark its changes as looked at
  // (ORGANIZATION_PROFILE_CHECKED); and when staff close the reports made about
  // an organization (ORGANIZATION_REPORTS_DISMISSED, ORGANIZATION_REPORTS_HANDLED);
  // and when staff confirm a verified organization's registration number and
  // country against its certificate (ORGANIZATION_REGISTRATION_CONFIRMED).
  adminAuditLog: defineTable({
    actorId: v.id("users"),
    action: v.union(
      v.literal("ORGANIZATION_PROFILE_UPDATED"),
      v.literal("ORGANIZATION_PROFILE_CLEARED"),
      v.literal("ORGANIZATION_PROFILE_CHECKED"),
      v.literal("ORGANIZATION_REPORTS_DISMISSED"),
      v.literal("ORGANIZATION_REPORTS_HANDLED"),
      v.literal("ORGANIZATION_SUSPENDED"),
      v.literal("ORGANIZATION_REINSTATED"),
      v.literal("ORGANIZATION_REGISTRATION_CONFIRMED"),
      v.literal("DOCUMENT_REVIEWED"),
      v.literal("ORGANIZATION_VERIFIED"),
      v.literal("ORGANIZATION_REJECTED"),
      v.literal("PAYOUT_HOLD_PLACED"),
      v.literal("PAYOUT_HOLD_RELEASED"),
      v.literal("KYC_APPROVED"),
      v.literal("KYC_REJECTED"),
      v.literal("PAYOUT_ACCOUNT_APPROVED"),
      v.literal("PAYOUT_ACCOUNT_REJECTED"),
      v.literal("PAYOUT_ACCOUNT_CHANGED"),
      v.literal("KYC_ESCALATED"),
      v.literal("RISK_RATED"),
      v.literal("RISK_OVERRIDDEN"),
      v.literal("EDD_FLAGGED"),
      v.literal("EDD_RECORDED"),
      v.literal("ORGANIZATION_ESCALATED"),
      v.literal("BENEFICIAL_OWNER_ADDED"),
      v.literal("BENEFICIAL_OWNER_REMOVED"),
      v.literal("TESTIMONIAL_APPROVED"),
      v.literal("TESTIMONIAL_REJECTED"),
      v.literal("PAYOUT_APPROVED"),
      v.literal("PAYOUT_REJECTED"),
      v.literal("PAYOUT_PAID"),
      v.literal("PAYOUT_FAILED"),
      v.literal("DONATION_REFUNDED"),
      v.literal("FUNDRAISER_UPDATE_HIDDEN"),
      v.literal("FUNDRAISER_UPDATE_RESTORED"),
      v.literal("FUNDRAISER_COMMENT_HIDDEN"),
      v.literal("FUNDRAISER_COMMENT_RESTORED"),
      v.literal("FUNDRAISER_COMMENT_REPORTS_DISMISSED"),
      v.literal("FUNDRAISER_SUSPENDED"),
      v.literal("FUNDRAISER_REINSTATED"),
      v.literal("FUNDRAISER_REPORTS_DISMISSED"),
    ),
    organizationId: v.optional(v.id("organizations")),
    fundraiserId: v.optional(v.id("fundraisers")),
    donationId: v.optional(v.id("donations")),
    testimonialId: v.optional(v.id("testimonials")),
    fundraiserUpdateId: v.optional(v.id("fundraiserUpdates")),
    fundraiserCommentId: v.optional(v.id("fundraiserComments")),
    payoutId: v.optional(v.id("payouts")),
    kycSubmissionId: v.optional(v.id("kycSubmissions")),
    payoutAccountId: v.optional(v.id("payoutAccounts")),
    documentId: v.optional(v.id("organizationDocuments")),
    statusBefore: v.optional(v.string()),
    statusAfter: v.optional(v.string()),
    note: v.optional(v.string()),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_fundraiserId", ["fundraiserId"])
    .index("by_kycSubmissionId", ["kycSubmissionId"])
    .index("by_payoutAccountId", ["payoutAccountId"])
    .index("by_actorId", ["actorId"]),

  // An individual fundraiser's application for a verification tier (policy
  // 5.3). Every application is kept, approved or not, as the record of who was
  // checked, by whom and against what (policy 15). A user's tier is the
  // highest one with an APPROVED submission; see lib/kycTier.ts.
  //
  // Tier 1 submissions carry the identity fields, Tier 2 ones the KRA PIN.
  // Never return a whole row to the client: it holds an ID number.
  kycSubmissions: defineTable({
    userId: v.id("users"),
    requestedTier: kycRequestedTierValidator,
    status: kycSubmissionStatusValidator,
    legalName: v.optional(v.string()),
    idType: v.optional(kycIdTypeValidator),
    idNumber: v.optional(v.string()), // normalized: upper-case, no spaces
    phoneNumber: v.optional(v.string()), // +254...
    campaignPurpose: v.optional(v.string()),
    // What a Tier 1 applicant declares about themselves and the money (policy
    // 5.7, 7, 9). Applications made before these were asked have none.
    residenceCountry: v.optional(v.string()), // ISO 3166-1 alpha-2
    expectedAmountKes: v.optional(v.number()),
    expectedTimeline: v.optional(expectedTimelineValidator),
    pepDeclared: v.optional(v.boolean()),
    pepDetails: v.optional(v.string()),
    prohibitedActivitiesAcknowledged: v.optional(v.boolean()),
    kraPin: v.optional(v.string()),
    submittedAt: v.number(),
    // Set when a reviewer passes it to the MLRO. Never shown to the applicant.
    escalatedAt: v.optional(v.number()),
    reviewedBy: v.optional(v.id("users")),
    reviewedAt: v.optional(v.number()),
    // What the reviewer confirmed before approving.
    confirmedChecks: v.optional(v.array(kycReviewCheckValidator)),
    // Shown to the fundraiser, so it must never hint at a suspicion.
    rejectionReason: v.optional(v.string()),
  })
    .index("by_userId", ["userId"])
    .index("by_userId_and_status", ["userId", "status"])
    .index("by_status_and_submittedAt", ["status", "submittedAt"])
    // Finds the same ID, or the same phone number, on more than one account.
    .index("by_idType_and_idNumber_and_status", [
      "idType",
      "idNumber",
      "status",
    ])
    .index("by_phoneNumber_and_status", ["phoneNumber", "status"]),

  // How risky an individual fundraiser is, and what enhanced due diligence has
  // been done (policy 4.3, 7, 8). One row per person, made when their Level 1
  // is approved and updated by the MLRO. The inputs are kept next to the result
  // so the rating can be worked out again (packages/shared/src/risk.ts) when something changes.
  // Staff only: never return it to the person it is about (policy 12.3).
  customerRiskProfiles: defineTable({
    userId: v.id("users"),
    // The Level 1 application it was first rated on.
    kycSubmissionId: v.id("kycSubmissions"),

    // Inputs.
    residenceCountry: v.string(),
    expectedAmountKes: v.number(),
    pepOutcome: pepOutcomeValidator,
    behaviour: riskLevelValidator,
    mlroFlagged: v.boolean(),
    overrideRating: v.optional(riskLevelValidator),
    overrideReason: v.optional(v.string()),

    // Result.
    rating: riskLevelValidator,
    computedRating: riskLevelValidator,
    factors: riskFactorsValidator,
    eddReasons: v.array(eddReasonValidator),
    ratedAt: v.number(),
    ratedBy: v.id("users"),
    // When the customer is next reviewed (policy 5.10).
    nextReviewDue: v.number(),

    // The enhanced due diligence record, once done. Cleared when a new reason
    // for it turns up, so it has to be done again.
    eddCompletedAt: v.optional(v.number()),
    eddCompletedBy: v.optional(v.id("users")),
    sourceOfFunds: v.optional(v.string()),
    sourceOfWealth: v.optional(v.string()),
    eddNote: v.optional(v.string()),
  }).index("by_userId", ["userId"]),

  kycDocuments: defineTable({
    submissionId: v.id("kycSubmissions"),
    userId: v.id("users"),
    documentType: kycDocumentTypeValidator,
    storageId: v.id("_storage"),
    fileName: v.string(),
    contentType: v.string(),
    size: v.number(),
    createdAt: v.number(),
  })
    .index("by_submissionId", ["submissionId"])
    .index("by_storageId", ["storageId"]),

  // Where a verified fundraiser or organization can be paid (policy 5.5).
  // Details never change once saved: to change where money goes, add another
  // account and choose it (see fundraiserPayoutAccounts), so every change is a
  // new row to verify and a record of what was used when.
  //
  // Whoever registered it is userId; organizationId is set when the account
  // belongs to an organization. Never return a whole row to the client: it
  // holds a full account number.
  payoutAccounts: defineTable({
    userId: v.id("users"),
    organizationId: v.optional(v.id("organizations")),
    method: payoutMethodValidator,
    // OWN: in the fundraiser's or organization's name. THIRD_PARTY: a verified
    // beneficiary's (a hospital, a school), which needs a justification.
    holder: payoutHolderValidator,
    accountName: v.string(),
    mpesaNumber: v.optional(v.string()), // +254...
    bankName: v.optional(v.string()),
    bankAccountNumber: v.optional(v.string()), // digits only
    justification: v.optional(v.string()),
    // The file that shows the account is what it says. Not needed when the
    // account is the mobile number already verified at Level 1.
    proofStorageId: v.optional(v.id("_storage")),
    proofFileName: v.optional(v.string()),
    proofContentType: v.optional(v.string()),
    proofSize: v.optional(v.number()),
    status: payoutAccountStatusValidator,
    verifiedVia: v.optional(payoutVerifiedViaValidator),
    createdAt: v.number(),
    reviewedBy: v.optional(v.id("users")),
    reviewedAt: v.optional(v.number()),
    confirmedChecks: v.optional(v.array(payoutAccountReviewCheckValidator)),
    // Shown to the owner, so it must never hint at a suspicion.
    rejectionReason: v.optional(v.string()),
    closedAt: v.optional(v.number()),
  })
    .index("by_userId", ["userId"])
    .index("by_organizationId", ["organizationId"])
    .index("by_status_and_createdAt", ["status", "createdAt"])
    .index("by_proofStorageId", ["proofStorageId"])
    // Find the same number or account behind more than one owner (policy 10).
    .index("by_mpesaNumber_and_status", ["mpesaNumber", "status"])
    .index("by_bankAccountNumber_and_status", ["bankAccountNumber", "status"]),

  // Which payout account a fundraiser is paid to. One row per fundraiser, kept
  // out of the fundraiser document because public queries return that whole
  // document. changedAt is set only when an account was replaced by another,
  // and starts the temporary hold in policy 5.5.
  fundraiserPayoutAccounts: defineTable({
    fundraiserId: v.id("fundraisers"),
    payoutAccountId: v.id("payoutAccounts"),
    selectedBy: v.id("users"),
    selectedAt: v.number(),
    changedAt: v.optional(v.number()),
  })
    .index("by_fundraiserId", ["fundraiserId"])
    .index("by_payoutAccountId", ["payoutAccountId"]),

  // Staff holds on releasing a fundraiser's money (policy 3.3: the MLRO can
  // block payouts). Kept in a table of their own rather than on the
  // fundraiser: public queries return fundraiser documents, and the reason for
  // a hold must never reach the fundraiser (policy 12.3, no tipping off). A
  // released hold stays as a row, so the history is a record (policy 15).
  fundraiserPayoutHolds: defineTable({
    fundraiserId: v.id("fundraisers"),
    status: v.union(v.literal("ACTIVE"), v.literal("RELEASED")),
    reason: v.string(),
    placedBy: v.id("users"),
    placedAt: v.number(),
    releasedBy: v.optional(v.id("users")),
    releasedAt: v.optional(v.number()),
    releaseNote: v.optional(v.string()),
  }).index("by_fundraiserId_and_status", ["fundraiserId", "status"]),

  // What a fundraiser has earned and what has already left. Kept apart from the
  // fundraiser document because public queries return that whole document.
  // All amounts are KES, after the platform fee.
  //
  //   settledNet  every completed donation that is past its settlement delay
  //   pendingNet  completed donations still inside it (PayPal)
  //   reserved    payouts asked for or approved but not yet sent
  //   paid        payouts that have been sent
  //
  // The withdrawable amount is settledNet - reserved - paid. A payout request
  // takes its amount out of that in the same transaction that creates it, so
  // two requests can never claim the same money. packages/backend/convex/payoutBalances.ts can
  // rebuild every figure from the donations and payouts, which stay the record.
  fundraiserBalances: defineTable({
    fundraiserId: v.id("fundraisers"),
    settledNet: v.number(),
    pendingNet: v.number(),
    reserved: v.number(),
    paid: v.number(),
    updatedAt: v.number(),
  }).index("by_fundraiserId", ["fundraiserId"]),

  // One request to send a fundraiser some of its money to its verified payout
  // account (AML policy 5.5). Staff approve it, send the money themselves,
  // then record the reference. Every request is kept, whatever its outcome, as
  // the record of what was paid out and who decided (policy 15).
  payouts: defineTable({
    fundraiserId: v.id("fundraisers"),
    // Whose verification level applies: the fundraiser's creator.
    ownerUserId: v.id("users"),
    organizationId: v.optional(v.id("organizations")),
    requestedBy: v.id("users"),
    payoutAccountId: v.id("payoutAccounts"),
    // Where it goes, as the owner saw it when they asked. Stays correct if
    // the account is closed later.
    destination: v.string(),
    // KES taken from the balance. Any transfer charge comes off what the
    // fundraiser receives, not off this.
    amount: v.number(),
    status: v.union(
      v.literal("REQUESTED"),
      v.literal("APPROVED"),
      v.literal("PAID"),
      v.literal("REJECTED"),
      v.literal("CANCELLED"),
      v.literal("FAILED"),
    ),
    // The owner's total payouts would pass the Level 2 limit (policy 5.3), so
    // the approval has to record a note.
    needsEnhancedApproval: v.boolean(),
    requestedAt: v.number(),
    approvedBy: v.optional(v.id("users")),
    approvedAt: v.optional(v.number()),
    approvalNote: v.optional(v.string()),
    rejectedBy: v.optional(v.id("users")),
    rejectedAt: v.optional(v.number()),
    // Shown to the owner, so it must never hint at a suspicion.
    rejectionReason: v.optional(v.string()),
    cancelledAt: v.optional(v.number()),
    // An organization can have several owners, so which one is recorded.
    cancelledBy: v.optional(v.id("users")),
    paidBy: v.optional(v.id("users")),
    paidAt: v.optional(v.number()),
    // The M-Pesa code or bank reference of the transfer staff made.
    providerReference: v.optional(v.string()),
    transferFeeAmount: v.optional(v.number()),
    failedBy: v.optional(v.id("users")),
    failedAt: v.optional(v.number()),
    // Staff only.
    failureReason: v.optional(v.string()),
  })
    .index("by_fundraiserId_and_requestedAt", ["fundraiserId", "requestedAt"])
    .index("by_fundraiserId_and_status", ["fundraiserId", "status"])
    .index("by_status_and_requestedAt", ["status", "requestedAt"])
    .index("by_ownerUserId_and_status", ["ownerUserId", "status"])
    .index("by_providerReference", ["providerReference"]),

  organizationMembers: defineTable({
    organizationId: v.id("organizations"),
    userId: v.id("users"),
    role: v.union(v.literal("OWNER"), v.literal("ADMIN"), v.literal("MEMBER")),
    joinedAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_userId", ["userId"])
    .index("by_organizationId_and_userId", ["organizationId", "userId"]),

  organizationInvites: defineTable({
    organizationId: v.id("organizations"),
    email: v.string(),
    role: v.union(v.literal("ADMIN"), v.literal("MEMBER")),
    invitedBy: v.id("users"),
    token: v.string(),
    status: v.union(
      v.literal("PENDING"),
      v.literal("ACCEPTED"),
      v.literal("DECLINED"),
      v.literal("EXPIRED"),
      v.literal("REVOKED"),
    ),
    expiresAt: v.number(),
    acceptedAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    .index("by_organizationId", ["organizationId"])
    .index("by_email", ["email"])
    .index("by_token", ["token"]),

  fxRates: defineTable({
    pair: v.string(), // e.g. "USD_KES" — lets you add more pairs later without a migration
    rate: v.number(),
    fetchedAt: v.number(),
  }).index("by_pair", ["pair"]),

  // People who asked, in the footer, to hear from GoUplift. Nothing is sent
  // from here yet: this is the list to send from once there is something to
  // send. One row per address, stored in lower case. consentedAt is when they
  // ticked the box that says what the address will be used for.
  newsletterSignups: defineTable({
    email: v.string(),
    consentedAt: v.number(),
    source: v.literal("footer"),
  }).index("by_email", ["email"]),

  rateLimits: defineTable({
    key: v.string(), // e.g. "donate:email:user@example.com" or "donate:ip:1.2.3.4"
    count: v.number(),
    windowStart: v.number(), // timestamp
  }).index("by_key", ["key"]),

  // Where an organization wants to be told about things that happen to it.
  // Kept small and rarely written: nothing that changes on every delivery
  // lives here (that is what webhookDeliveries is for), so busy periods can't
  // make writers fight over one endpoint document.
  webhookEndpoints: defineTable({
    organizationId: v.id("organizations"),
    url: v.string(), // validated by packages/shared/src/validations/webhook.ts
    // Signs every request. Needed in the clear to compute the signature, so it
    // is never returned by a query: only shown to the owner when it is created
    // or rolled.
    secret: v.string(),
    isActive: v.boolean(),
    createdBy: v.id("users"),
    createdAt: v.number(),
    updatedAt: v.number(),
  }).index("by_organizationId", ["organizationId"]),

  // One row per event per endpoint, written in the same step that decides the
  // event happened (so a delivery can't be lost between "donation completed"
  // and "told the organization"), then worked through by the delivery action.
  webhookDeliveries: defineTable({
    endpointId: v.id("webhookEndpoints"),
    organizationId: v.id("organizations"),
    eventId: v.string(), // stable across retries; receivers dedupe on it
    eventType: webhookEventTypeValidator,
    payload: v.string(), // the exact JSON body that is signed and sent
    status: webhookDeliveryStatusValidator,
    attempts: v.number(),
    lastAttemptAt: v.optional(v.number()),
    nextAttemptAt: v.optional(v.number()),
    lastStatusCode: v.optional(v.number()),
    lastError: v.optional(webhookErrorValidator),
    deliveredAt: v.optional(v.number()),
    createdAt: v.number(),
  })
    // Newest first for the delivery log, and cleanup by endpoint.
    .index("by_endpointId", ["endpointId"])
    // "Have we already queued this event for this endpoint?"
    .index("by_endpointId_and_eventId", ["endpointId", "eventId"]),

  // One row (key "global") of public, homepage-facing totals. Rebuilt on a
  // schedule by the platformStats:refresh job (see crons.ts), so the homepage
  // never scans fundraisers at request time.
  platformStats: defineTable({
    key: v.literal("global"),
    // Sum of amountRaised over KES fundraisers that went live.
    totalRaisedKes: v.number(),
    // Sum of donorCount. That counter goes up once per completed donation,
    // so it counts donations, not unique donors.
    totalDonations: v.number(),
    fundraisersLaunched: v.number(),
    activeFundraisers: v.number(),
    // ACTIVE, public fundraisers per type. Bounded by the number of types.
    categories: v.array(v.object({ type: v.string(), count: v.number() })),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  // Something that went wrong behind the scenes with a payment (see
  // packages/shared/src/system-alerts.ts for the kinds). One open row per problem: the same
  // problem happening again adds to `count` instead of adding a row, so a
  // provider retrying a failing notification doesn't bury the page. It holds
  // no payload and no personal details, only what staff need to find the
  // payment in the provider's dashboard.
  // Every change to someone's staff role, kept for good (admin:setUserRole).
  // Roles are only ever changed from the command line, so there is no signed-in
  // person to record as the one who did it.
  staffRoleChanges: defineTable({
    userId: v.id("users"),
    // The address at the time, so the record still reads right if it changes.
    email: v.string(),
    roleBefore: v.union(
      v.literal("USER"),
      v.literal("MODERATOR"),
      v.literal("ADMIN"),
    ),
    roleAfter: v.union(
      v.literal("USER"),
      v.literal("MODERATOR"),
      v.literal("ADMIN"),
    ),
    // Whether their email was confirmed when the role was changed.
    emailConfirmed: v.boolean(),
    changedAt: v.number(),
  }).index("by_userId", ["userId"]),

  systemAlerts: defineTable({
    kind: literalUnion(SYSTEM_ALERT_KINDS),
    // What it is about when one kind covers many payments: the provider's id
    // for the payment or notification. Empty for a problem with the setup.
    reference: v.optional(v.string()),
    status: v.union(v.literal("OPEN"), v.literal("RESOLVED")),
    // From the latest time it happened. Scrubbed of emails and phone numbers.
    detail: v.optional(v.string()),
    count: v.number(),
    firstSeenAt: v.number(),
    lastSeenAt: v.number(),
    // When staff were last emailed about it.
    lastNotifiedAt: v.optional(v.number()),
    resolvedBy: v.optional(v.id("users")),
    resolvedAt: v.optional(v.number()),
    resolveNote: v.optional(v.string()),
  })
    // The open rows of one kind, to fold a repeat into the right one.
    .index("by_kind_and_status", ["kind", "status"])
    // The admin page (newest first) and the clean-up of old resolved rows.
    .index("by_status_and_lastSeenAt", ["status", "lastSeenAt"]),
});
