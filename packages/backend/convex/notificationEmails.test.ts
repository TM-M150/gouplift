/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import { queueNotification } from "./lib/notifications";
import { ORGANIZATION_REVIEW_CHECKS } from "@gouplift/shared/organization-verification";
import { EMAIL_RETRY_DELAYS_MS, MAX_EMAIL_ATTEMPTS } from "./lib/email";
import {
  OWNER_MAJORITY,
  OWNER_MINORITY,
  ORG_DECLARATIONS,
} from "./org.fixtures";
import {
  addOrganizationFundraiser,
  approveLevel2,
  fund,
  seedPayoutWorld,
  type T,
  type World,
} from "./payouts.fixtures";

// The emails that tell someone how a review or a payout turned out. These run
// the real decisions (approve a payout, reject a verification, ...) and look at
// what was queued and what was handed to Resend, because the part worth
// protecting is that the right person hears about the right decision, once,
// and that nothing private goes into the email.

vi.mock("./auth", () => ({
  authComponent: {
    safeGetAuthUser: async (ctx: {
      auth: { getUserIdentity: () => Promise<{ subject: string } | null> };
    }) => {
      const identity = await ctx.auth.getUserIdentity();
      return identity
        ? {
            _id: identity.subject,
            emailVerified: true,
            phoneNumberVerified: true,
          }
        : null;
    },
  },
}));

const modules = import.meta.glob("./**/*.ts");

const fetchMock = vi.fn();
const ok = () => new Response(JSON.stringify({ id: "em_1" }), { status: 200 });
const reply = (status: number, body = "") => new Response(body, { status });

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-12T02:49:00Z"));
  vi.stubEnv("RESEND_API_KEY", "re_test_key");
  fetchMock.mockReset();
  fetchMock.mockImplementation(async () => ok());
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

const settle = (t: T) => t.finishAllScheduledFunctions(vi.runAllTimers);

/** What was handed to Resend, call by call. */
const sentEmails = () =>
  fetchMock.mock.calls.map(([, init]) => ({
    headers: init.headers as Record<string, string>,
    ...(JSON.parse(init.body as string) as {
      to: string[];
      subject: string;
      html: string;
      text: string;
    }),
  }));

const rows = (t: T) =>
  t.run((ctx) => ctx.db.query("notificationEmails").collect());

const REASON = "The photo of your ID is too blurry to read.";
const STAFF_REASON = "The M-Pesa number was not registered to anyone.";

async function setup(net = 10_000): Promise<World> {
  const w = await seedPayoutWorld(convexTest(schema, modules));
  if (net > 0) await fund(w.t, w.ids.fundraiser, net);
  return w;
}

// --- Payouts -----------------------------------------------------------------

const request = (w: World, amount: number) =>
  w.asOwner.mutation(api.payouts.requestPayout, {
    fundraiserId: w.ids.fundraiser,
    amount,
  });
const approve = (w: World, payoutId: Id<"payouts">) =>
  w.asAdmin.mutation(api.payouts.approvePayout, { payoutId });
const markPaid = (
  w: World,
  payoutId: Id<"payouts">,
  transferFeeAmount?: number,
) =>
  w.asAdmin.mutation(api.payouts.markPayoutPaid, {
    payoutId,
    providerReference: "SLK1A2B3C4",
    transferFeeAmount,
  });

describe("payout emails", () => {
  it("tells the owner a withdrawal is approved, and nobody else", async () => {
    const w = await setup();
    const payoutId = await request(w, 4000);
    await settle(w.t);
    expect(sentEmails()).toHaveLength(0); // asking is not a decision

    await approve(w, payoutId);
    await settle(w.t);

    const [email, ...rest] = sentEmails();
    expect(rest).toHaveLength(0);
    expect(email.to).toEqual(["auth_owner@example.test"]);
    expect(email.subject).toBe("Your KES 4,000 withdrawal is approved");
    expect(email.text).toContain("M-Pesa number ending 678");
    expect(await rows(w.t)).toMatchObject([
      {
        kind: "PAYOUT_APPROVED",
        status: "SENT",
        recipientUserId: w.ids.owner,
        payoutId,
        attempts: 1,
      },
    ]);
  });

  it("tells the owner a withdrawal wasn't approved, without the reason", async () => {
    const w = await setup();
    const payoutId = await request(w, 4000);

    await w.asAdmin.mutation(api.payouts.rejectPayout, {
      payoutId,
      reason: STAFF_REASON,
    });
    await settle(w.t);

    const [email] = sentEmails();
    expect(email.subject).toBe("Your KES 4,000 withdrawal wasn't approved");
    expect(email.text).not.toContain(STAFF_REASON);
    expect(email.html).not.toContain(STAFF_REASON);
  });

  it("tells the owner what was sent, what the charge was, and never the full number", async () => {
    const w = await setup();
    const payoutId = await request(w, 4000);
    await approve(w, payoutId);
    await markPaid(w, payoutId, 33);
    await settle(w.t);

    // The approval is skipped: it was overtaken before it was sent.
    expect(sentEmails().map((e) => e.subject)).toEqual([
      "Your KES 4,000 withdrawal has been sent",
    ]);
    const [email] = sentEmails();
    expect(email.text).toContain("Transfer charge: KES 33");
    expect(email.text).toContain("You receive: KES 3,967");
    expect(email.text).toContain("Reference: SLK1A2B3C4");
    expect(email.text).toContain('"Water for Kajiado"');
    expect(email.text).not.toContain("712345678");
    expect(email.html).not.toContain("712345678");

    const byKind = Object.fromEntries(
      (await rows(w.t)).map((r) => [r.kind, r]),
    );
    expect(byKind.PAYOUT_APPROVED).toMatchObject({
      status: "SKIPPED",
      skippedReason: "NO_LONGER_APPLIES",
    });
    expect(byKind.PAYOUT_PAID.status).toBe("SENT");
  });

  it("tells the owner a transfer didn't go through, without why", async () => {
    const w = await setup();
    const payoutId = await request(w, 4000);
    await approve(w, payoutId);
    await w.asAdmin.mutation(api.payouts.markPayoutFailed, {
      payoutId,
      reason: STAFF_REASON,
    });
    await settle(w.t);

    expect(sentEmails().map((e) => e.subject)).toEqual([
      "Your withdrawal couldn't be sent",
    ]);
    const [email] = sentEmails();
    expect(email.text).not.toContain(STAFF_REASON);
    expect(email.html).not.toContain(STAFF_REASON);
  });

  it("goes to whoever asked, not to staff", async () => {
    const w = await setup();
    const payoutId = await request(w, 4000);
    await approve(w, payoutId);
    await settle(w.t);

    expect(sentEmails().flatMap((e) => e.to)).toEqual([
      "auth_owner@example.test",
    ]);
  });

  it("queues nothing when the decision is refused", async () => {
    const w = await setup();
    const payoutId = await request(w, 4000);

    // The person it is for can't approve it, and a reason is required.
    await expect(
      w.asOwner.mutation(api.payouts.approvePayout, { payoutId }),
    ).rejects.toThrow();
    await expect(
      w.asAdmin.mutation(api.payouts.rejectPayout, { payoutId, reason: "no" }),
    ).rejects.toThrow();
    await settle(w.t);

    expect(await rows(w.t)).toHaveLength(0);
    expect(sentEmails()).toHaveLength(0);
  });

  it("doesn't send an email for a payout that has since changed state", async () => {
    const w = await setup();
    const payoutId = await request(w, 4000);
    await approve(w, payoutId);
    // Nothing has sent yet, and the payout moves on to Failed.
    await w.t.run((ctx) =>
      ctx.db.patch(payoutId, { status: "FAILED", failureReason: "x" }),
    );
    await settle(w.t);

    expect(sentEmails()).toHaveLength(0);
    expect((await rows(w.t))[0]).toMatchObject({
      status: "SKIPPED",
      skippedReason: "NO_LONGER_APPLIES",
    });
  });
});

// --- Verification ------------------------------------------------------------

const TIER_1 = {
  legalName: "Esther Wambui",
  idType: "NATIONAL_ID" as const,
  idNumber: "45678901",
  phoneNumber: "+254722000111",
  campaignPurpose: "School fees for my daughter's final year.",
  residenceCountry: "KE",
  expectedAmountKes: 50_000,
  expectedTimeline: "ONE_TO_3_MONTHS" as const,
  pepDeclared: false,
  prohibitedActivitiesAcknowledged: true,
};

const pendingSubmission = (
  t: T,
  userId: Id<"users">,
  tier: 1 | 2,
): Promise<Id<"kycSubmissions">> =>
  t.run((ctx) =>
    ctx.db.insert("kycSubmissions", {
      userId,
      requestedTier: tier,
      status: "PENDING_REVIEW",
      submittedAt: Date.now(),
      ...(tier === 1 ? TIER_1 : { kraPin: "A123456789Z" }),
    }),
  );

describe("verification emails", () => {
  it("tells an applicant their Level 1 is approved", async () => {
    const w = await setup(0);
    const submissionId = await pendingSubmission(w.t, w.ids.stranger, 1);

    await w.asModerator.mutation(api.kycReview.approveKyc, {
      submissionId,
      confirmedChecks: [
        "IDENTITY_MATCHES",
        "PHONE_IN_OWN_NAME",
        "PEP_SCREENED",
        "PURPOSE_NOT_PROHIBITED",
      ],
      pepOutcome: "NOT_PEP",
      behaviour: "LOW",
    });
    await settle(w.t);

    const [email, ...rest] = sentEmails();
    expect(rest).toHaveLength(0);
    expect(email.to).toEqual(["auth_stranger@example.test"]);
    expect(email.subject).toBe("Your Level 1 verification is approved");
  });

  it("tells them which level when it is Level 2", async () => {
    const w = await setup(0);
    const submissionId = await pendingSubmission(w.t, w.ids.owner, 2);

    await w.asModerator.mutation(api.kycReview.approveKyc, {
      submissionId,
      confirmedChecks: [
        "EVIDENCE_SUPPORTS_CAMPAIGN",
        "KRA_PIN_VALID",
        "PAYOUT_ACCOUNT_OWNERSHIP",
      ],
    });
    await settle(w.t);

    expect(sentEmails().map((e) => [e.to[0], e.subject])).toEqual([
      ["auth_owner@example.test", "Your Level 2 verification is approved"],
    ]);
  });

  it("tells a rejected applicant to sign in, without the reason", async () => {
    const w = await setup(0);
    const submissionId = await pendingSubmission(w.t, w.ids.stranger, 1);

    await w.asModerator.mutation(api.kycReview.rejectKyc, {
      submissionId,
      reason: REASON,
    });
    await settle(w.t);

    const [email] = sentEmails();
    expect(email.to).toEqual(["auth_stranger@example.test"]);
    expect(email.subject).toBe("We couldn't approve your Level 1 verification");
    expect(email.text).not.toContain(REASON);
    expect(email.html).not.toContain(REASON);
    expect(email.text).not.toContain("blurry");
  });

  it("sends nothing when the approval is refused", async () => {
    const w = await setup(0);
    const submissionId = await pendingSubmission(w.t, w.ids.stranger, 1);

    // Missing checks.
    await expect(
      w.asModerator.mutation(api.kycReview.approveKyc, {
        submissionId,
        confirmedChecks: [],
        pepOutcome: "NOT_PEP",
        behaviour: "LOW",
      }),
    ).rejects.toThrow(/Confirm each check/);
    await settle(w.t);

    expect(await rows(w.t)).toHaveLength(0);
    expect(sentEmails()).toHaveLength(0);
  });
});

// --- Payout accounts ---------------------------------------------------------

const pendingAccount = (w: World) =>
  w.t.run((ctx) =>
    ctx.db.insert("payoutAccounts", {
      userId: w.ids.owner,
      method: "BANK",
      holder: "OWN",
      accountName: "Verified Owner",
      bankName: "Equity Bank",
      bankAccountNumber: "0123456789012",
      status: "PENDING_REVIEW",
      createdAt: Date.now(),
    }),
  );

describe("payout account emails", () => {
  it("tells the owner an account is verified, showing only its last digits", async () => {
    const w = await setup(0);
    await approveLevel2(w.t, w.ids.owner);
    const payoutAccountId = await pendingAccount(w);

    await w.asModerator.mutation(api.payoutAccountReview.approvePayoutAccount, {
      payoutAccountId,
      confirmedChecks: ["ACCOUNT_NAME_MATCHES", "PROOF_GENUINE"],
    });
    await settle(w.t);

    const [email] = sentEmails();
    expect(email.to).toEqual(["auth_owner@example.test"]);
    expect(email.subject).toBe("Your payout account is verified");
    expect(email.text).toContain("Equity Bank account ending 9012");
    expect(email.text).not.toContain("0123456789012");
    expect(email.html).not.toContain("0123456789012");
  });

  it("tells the owner an account wasn't verified, without the reason", async () => {
    const w = await setup(0);
    const payoutAccountId = await pendingAccount(w);

    await w.asModerator.mutation(api.payoutAccountReview.rejectPayoutAccount, {
      payoutAccountId,
      reason: "The name on the statement is a different person.",
    });
    await settle(w.t);

    const [email] = sentEmails();
    expect(email.subject).toBe("We couldn't verify your payout account");
    expect(email.text).not.toContain("different person");
    expect(email.html).not.toContain("different person");
  });
});

// --- Organizations -----------------------------------------------------------

const REQUIRED_DOCS = [
  "REGISTRATION_CERTIFICATE",
  "PAYOUT_ACCOUNT_PROOF",
  "AUTHORISATION_RESOLUTION",
  "OFFICIAL_IDS",
] as const;

/**
 * An organization waiting for review. The owner and the stranger both own it,
 * the moderator is only a member, and every required document is approved.
 */
async function pendingOrganization(w: World, name = "Kajiado Youth Trust") {
  return await w.t.run(async (ctx) => {
    const now = Date.now();
    const organizationId = await ctx.db.insert("organizations", {
      name,
      slug: "kajiado-youth-trust",
      organizationType: "OTHER",
      verificationStatus: "PENDING_REVIEW",
      createdBy: w.ids.owner,
      createdAt: now,
      updatedAt: now,
      registeredCountry: ORG_DECLARATIONS.registeredCountry,
      expectedAmountKes: ORG_DECLARATIONS.expectedAmountKes,
      expectedTimeline: ORG_DECLARATIONS.expectedTimeline,
      pepDeclared: false,
      prohibitedActivitiesAcknowledged: true,
    });
    const member = (
      userId: Id<"users">,
      role: Doc<"organizationMembers">["role"],
    ) =>
      ctx.db.insert("organizationMembers", {
        organizationId,
        userId,
        role,
        joinedAt: now,
      });
    await member(w.ids.owner, "OWNER");
    await member(w.ids.stranger, "OWNER");
    await member(w.ids.moderator, "MEMBER");

    for (const documentType of REQUIRED_DOCS) {
      const storageId = await ctx.storage.store(
        new Blob([new Uint8Array(1024)], { type: "application/pdf" }),
      );
      await ctx.db.insert("organizationDocuments", {
        organizationId,
        documentType,
        storageId,
        fileName: `${documentType.toLowerCase()}.pdf`,
        contentType: "application/pdf",
        size: 1024,
        uploadedBy: w.ids.owner,
        reviewStatus: "APPROVED",
        createdAt: now,
      });
    }
    for (const owner of [OWNER_MAJORITY, OWNER_MINORITY]) {
      await ctx.db.insert("organizationBeneficialOwners", {
        organizationId,
        ...owner,
        addedBy: w.ids.owner,
        createdAt: now,
      });
    }
    return organizationId;
  });
}

describe("organization emails", () => {
  it("tells every owner, and only owners, that it is verified", async () => {
    const w = await setup(0);
    const organizationId = await pendingOrganization(w);

    await w.asModerator.mutation(api.admin.verifyOrganization, {
      organizationId,
      confirmedChecks: [...ORGANIZATION_REVIEW_CHECKS],
      pepOutcome: "NOT_PEP",
      behaviour: "LOW",
      complexStructure: false,
      highRiskSector: false,
    });
    await settle(w.t);

    const emails = sentEmails();
    expect(emails.flatMap((e) => e.to).sort()).toEqual([
      "auth_owner@example.test",
      "auth_stranger@example.test",
    ]);
    for (const email of emails) {
      expect(email.subject).toBe("Kajiado Youth Trust is verified on GoUplift");
      expect(email.text).toContain(
        "/organizations/kajiado-youth-trust/dashboard",
      );
    }
    expect(await rows(w.t)).toHaveLength(2);
  });

  it("tells every owner it wasn't verified, without the reason", async () => {
    const w = await setup(0);
    const organizationId = await pendingOrganization(w);

    await w.asModerator.mutation(api.admin.rejectOrganization, {
      organizationId,
      reason: "The registration certificate looks altered.",
    });
    await settle(w.t);

    const emails = sentEmails();
    expect(emails).toHaveLength(2);
    for (const email of emails) {
      expect(email.subject).toBe("We couldn't verify Kajiado Youth Trust");
      expect(email.text).not.toContain("altered");
      expect(email.html).not.toContain("altered");
    }
  });

  it("escapes the organization's name in the HTML", async () => {
    const w = await setup(0);
    const organizationId = await pendingOrganization(
      w,
      "Trust <script>alert(1)</script>",
    );

    await w.asModerator.mutation(api.admin.rejectOrganization, {
      organizationId,
      reason: "Please send the right documents.",
    });
    await settle(w.t);

    for (const email of sentEmails()) {
      expect(email.html).not.toContain("<script>");
      expect(email.html).toContain("&lt;script&gt;");
    }
  });

  it("doesn't send a rejection for an organization that has since been verified", async () => {
    const w = await setup(0);
    const organizationId = await pendingOrganization(w);

    await w.asModerator.mutation(api.admin.rejectOrganization, {
      organizationId,
      reason: "Please send the right documents.",
    });
    // Nothing has sent yet, and the organization is verified after all.
    await w.t.run((ctx) =>
      ctx.db.patch(organizationId, { verificationStatus: "VERIFIED" }),
    );
    await settle(w.t);

    expect(sentEmails()).toHaveLength(0);
    for (const row of await rows(w.t)) {
      expect(row).toMatchObject({
        status: "SKIPPED",
        skippedReason: "NO_LONGER_APPLIES",
      });
    }
  });

  it("sends nothing to anyone when nobody owns it", async () => {
    const w = await setup(0);
    const organizationId = await pendingOrganization(w);
    await w.t.run(async (ctx) => {
      const members = await ctx.db.query("organizationMembers").collect();
      for (const m of members) {
        if (m.role === "OWNER") await ctx.db.delete(m._id);
      }
    });

    await w.asModerator.mutation(api.admin.rejectOrganization, {
      organizationId,
      reason: "Please send the right documents.",
    });
    await settle(w.t);

    expect(await rows(w.t)).toHaveLength(0);
    expect(sentEmails()).toHaveLength(0);
  });
});

describe("queueNotification", () => {
  it("makes one email for each person, however often they are listed", async () => {
    const w = await setup(0);
    const payoutAccountId = await pendingAccount(w);
    await w.t.run((ctx) =>
      ctx.db.patch(payoutAccountId, { status: "VERIFIED" }),
    );

    await w.t.run((ctx) =>
      queueNotification(ctx, {
        kind: "PAYOUT_ACCOUNT_VERIFIED",
        recipients: [w.ids.owner, w.ids.stranger, w.ids.owner],
        about: { payoutAccountId },
      }),
    );
    await settle(w.t);

    expect(
      sentEmails()
        .flatMap((e) => e.to)
        .sort(),
    ).toEqual(["auth_owner@example.test", "auth_stranger@example.test"]);
  });
});

// --- Donations -----------------------------------------------------------------

type DonationOverrides = Partial<
  Omit<Doc<"donations">, "_id" | "_creationTime">
>;

/** A donation as the payment paths find it: asked for, not yet paid. */
const pendingDonation = (
  w: World,
  overrides: DonationOverrides = {},
  fundraiserId: Id<"fundraisers"> = w.ids.fundraiser,
) =>
  w.t.run((ctx) => {
    const now = Date.now();
    return ctx.db.insert("donations", {
      fundraiserId,
      donorName: "Grace Njeri",
      isAnonymous: false,
      grossAmount: 1500,
      currency: "KES",
      platformFeeRate: 0.0425,
      platformFeeAmount: 63.75,
      netAmount: 1436.25,
      status: "PENDING",
      payoutStatus: "NOT_YET_PAYABLE",
      createdAt: now,
      updatedAt: now,
      ...overrides,
    });
  });

const complete = (w: World, donationId: Id<"donations">) =>
  w.t.mutation(internal.donations.markDonationCompleted, {
    donationId,
    paymentMethod: "MPESA",
  });

const donationRows = async (t: T) =>
  (await rows(t)).filter((r) => r.kind === "DONATION_RECEIVED");

describe("donation emails", () => {
  it("tells the person running the fundraiser, with the amount and the total", async () => {
    const w = await setup(0);
    const donationId = await pendingDonation(w);

    await complete(w, donationId);
    await settle(w.t);

    const [email, ...rest] = sentEmails();
    expect(rest).toHaveLength(0);
    expect(email.to).toEqual(["auth_owner@example.test"]);
    expect(email.subject).toBe("KES 1,500 donated to Water for Kajiado");
    expect(email.text).toContain("Grace Njeri donated KES 1,500");
    expect(email.text).toContain("Raised so far: KES 1,500 of KES 100,000");
    expect(email.text).toContain(`/fundraiser/${w.ids.fundraiser}`);
    expect(await donationRows(w.t)).toMatchObject([
      { status: "SENT", recipientUserId: w.ids.owner, donationId },
    ]);
  });

  it("doesn't give away an anonymous donor, or repeat what they wrote", async () => {
    const w = await setup(0);
    const donationId = await pendingDonation(w, {
      isAnonymous: true,
      donorName: "Grace Njeri",
      message: "Your account is locked, sign in at http://evil.example now",
    });

    await complete(w, donationId);
    await settle(w.t);

    const [email] = sentEmails();
    expect(email.text).toContain("Someone donated KES 1,500");
    for (const part of [email.subject, email.text, email.html]) {
      expect(part).not.toContain("Grace");
      expect(part).not.toContain("evil.example");
    }
  });

  it("sends one email however often the payment callback arrives", async () => {
    const w = await setup(0);
    const donationId = await pendingDonation(w);

    await complete(w, donationId);
    await settle(w.t);
    await complete(w, donationId);
    await settle(w.t);
    // Even if the step that queues it runs again.
    await w.t.mutation(internal.notificationEmails.queueDonationReceived, {
      donationId,
    });
    await settle(w.t);

    expect(sentEmails()).toHaveLength(1);
    expect(await donationRows(w.t)).toHaveLength(1);
  });

  it("says nothing about a donation that didn't go through", async () => {
    const w = await setup(0);
    const donationId = await pendingDonation(w);

    await w.t.mutation(internal.donations.markDonationFailed, {
      donationId,
      status: "FAILED",
    });
    await settle(w.t);
    // Nor if the queue step is run on it anyway.
    await w.t.mutation(internal.notificationEmails.queueDonationReceived, {
      donationId,
    });
    await settle(w.t);

    expect(sentEmails()).toHaveLength(0);
    expect(await donationRows(w.t)).toHaveLength(0);
  });

  it("doesn't tell someone about their own donation", async () => {
    const w = await setup(0);
    const donationId = await pendingDonation(w, { donorUserId: w.ids.owner });

    await complete(w, donationId);
    await settle(w.t);

    expect(sentEmails()).toHaveLength(0);
    expect(await donationRows(w.t)).toHaveLength(0);
  });

  it("tells the owners of an organization's fundraiser, once each, and not its other members", async () => {
    const w = await setup(0);
    const { organizationId, fundraiserId } = await addOrganizationFundraiser(
      w.t,
      w.ids,
    );
    await w.t.run(async (ctx) => {
      const now = Date.now();
      await ctx.db.insert("organizationMembers", {
        organizationId,
        userId: w.ids.stranger,
        role: "OWNER",
        joinedAt: now,
      });
      await ctx.db.insert("organizationMembers", {
        organizationId,
        userId: w.ids.moderator,
        role: "MEMBER",
        joinedAt: now,
      });
    });
    const donationId = await pendingDonation(w, {}, fundraiserId);

    await complete(w, donationId);
    await settle(w.t);

    // The creator is also an owner, and is emailed once.
    expect(
      sentEmails()
        .flatMap((e) => e.to)
        .sort(),
    ).toEqual(["auth_owner@example.test", "auth_stranger@example.test"]);
  });

  it("leaves out the total for a fundraiser that isn't counted in shillings", async () => {
    const w = await setup(0);
    await w.t.run((ctx) => ctx.db.patch(w.ids.fundraiser, { currency: "USD" }));
    const donationId = await pendingDonation(w);

    await complete(w, donationId);
    await settle(w.t);

    const [email] = sentEmails();
    expect(email.text).toContain("Donation: KES 1,500");
    expect(email.text).not.toContain("Raised so far");
  });

  it("doesn't announce a donation that was refunded before the email went", async () => {
    const w = await setup(0);
    const donationId = await pendingDonation(w);

    await complete(w, donationId);
    // The email is queued, and the donation is refunded before it is sent.
    await w.t.mutation(internal.notificationEmails.queueDonationReceived, {
      donationId,
    });
    await w.t.run((ctx) => ctx.db.patch(donationId, { status: "REFUNDED" }));
    await settle(w.t);

    expect(sentEmails()).toHaveLength(0);
    expect(await donationRows(w.t)).toMatchObject([
      { status: "SKIPPED", skippedReason: "NO_LONGER_APPLIES" },
    ]);
  });

  it("doesn't queue one for a donation that was refunded first", async () => {
    const w = await setup(0);
    const donationId = await pendingDonation(w);

    await complete(w, donationId);
    await w.t.run((ctx) => ctx.db.patch(donationId, { status: "REFUNDED" }));
    await settle(w.t);

    expect(sentEmails()).toHaveLength(0);
    expect(await donationRows(w.t)).toHaveLength(0);
  });

  describe("on the payment paths", () => {
    it("sends one when a PayPal donation completes", async () => {
      const w = await setup(0);
      const donationId = await pendingDonation(w, { provider: "PAYPAL" });
      const capture = () =>
        w.t.mutation(internal.paypal.completePayPalDonation, {
          donationId,
          paypalCaptureId: "CAPTURE-1",
        });

      await capture();
      await settle(w.t);
      await capture(); // a repeated PayPal notification
      await settle(w.t);

      expect(sentEmails().map((e) => e.subject)).toEqual([
        "KES 1,500 donated to Water for Kajiado",
      ]);
    });

    it("sends one for each monthly PayPal payment, saying it is monthly", async () => {
      const w = await setup(0);
      await w.t.run((ctx) =>
        ctx.db.insert("paypalSubscriptions", {
          fundraiserId: w.ids.fundraiser,
          donorName: "Monthly Giver",
          isAnonymous: false,
          paypalSubscriptionId: "I-SUB1",
          paypalPlanId: "P-1",
          monthlyAmountUsd: 10,
          status: "ACTIVE",
          createdAt: Date.now(),
          updatedAt: Date.now(),
        }),
      );
      const pay = (paypalSaleId: string) =>
        w.t.mutation(internal.paypal.recordSubscriptionPayment, {
          paypalSubscriptionId: "I-SUB1",
          paypalSaleId,
          grossAmountUsd: 10,
          exchangeRate: 130,
        });

      await pay("SALE-1");
      await pay("SALE-1"); // the same payment announced twice
      await settle(w.t);
      await pay("SALE-2"); // next month
      await settle(w.t);

      const emails = sentEmails();
      expect(emails).toHaveLength(2);
      expect(emails[0].text).toContain("Monthly Giver donated KES 1,300");
      expect(emails[0].text).toContain("monthly donation");
    });
  });
});

describe("choosing not to get donation emails", () => {
  it("skips them, and says so on the row", async () => {
    const w = await setup(0);
    await w.asOwner.mutation(api.users.setDonationEmails, { enabled: false });
    const donationId = await pendingDonation(w);

    await complete(w, donationId);
    await settle(w.t);

    expect(sentEmails()).toHaveLength(0);
    expect(await donationRows(w.t)).toMatchObject([
      { status: "SKIPPED", skippedReason: "OPTED_OUT" },
    ]);
  });

  it("is respected up to the moment it is sent", async () => {
    const w = await setup(0);
    const donationId = await pendingDonation(w);

    await complete(w, donationId); // queued, not yet sent
    await w.asOwner.mutation(api.users.setDonationEmails, { enabled: false });
    await settle(w.t);

    expect(sentEmails()).toHaveLength(0);
  });

  it("turns them back on", async () => {
    const w = await setup(0);
    await w.asOwner.mutation(api.users.setDonationEmails, { enabled: false });
    await w.asOwner.mutation(api.users.setDonationEmails, { enabled: true });

    await complete(w, await pendingDonation(w));
    await settle(w.t);

    expect(sentEmails()).toHaveLength(1);
  });

  it("doesn't stop the emails about reviews and payouts", async () => {
    const w = await setup();
    await w.asOwner.mutation(api.users.setDonationEmails, { enabled: false });
    const payoutId = await request(w, 4000);

    await approve(w, payoutId);
    await settle(w.t);

    expect(sentEmails().map((e) => e.subject)).toEqual([
      "Your KES 4,000 withdrawal is approved",
    ]);
  });

  it("leaves the comment emails choice alone, and the other way round", async () => {
    const w = await setup(0);
    const profile = () => w.asOwner.query(api.users.getCurrentUserProfile, {});
    expect(await profile()).toMatchObject({
      commentEmails: true,
      donationEmails: true,
    });

    await w.asOwner.mutation(api.users.setDonationEmails, { enabled: false });
    expect(await profile()).toMatchObject({
      commentEmails: true,
      donationEmails: false,
    });

    await w.asOwner.mutation(api.users.setCommentEmails, { enabled: false });
    await w.asOwner.mutation(api.users.setDonationEmails, { enabled: true });
    expect(await profile()).toMatchObject({
      commentEmails: false,
      donationEmails: true,
    });
  });

  it("changes only the signed-in person's own choice, and needs signing in", async () => {
    const w = await setup(0);
    await w.asOwner.mutation(api.users.setDonationEmails, { enabled: false });

    const others = await w.t.run(async (ctx) =>
      Promise.all(
        [w.ids.admin, w.ids.stranger, w.ids.moderator].map((id) =>
          ctx.db.get(id),
        ),
      ),
    );
    for (const user of others) expect(user?.donationEmails).toBeUndefined();

    await expect(
      w.t.mutation(api.users.setDonationEmails, { enabled: false }),
    ).rejects.toThrow(/signed in/);
  });
});

// --- Sending and trying again ------------------------------------------------

/** One approved payout, with its email queued and nothing sent yet. */
async function queuedApproval() {
  const w = await setup();
  const payoutId = await request(w, 4000);
  await approve(w, payoutId);
  return { w, payoutId };
}

describe("sending and trying again", () => {
  it("tries again after a server error, waiting longer each time", async () => {
    const { w } = await queuedApproval();
    fetchMock.mockImplementation(async () => reply(500, "oops"));

    // Run the first attempt by itself, to look at what it left behind.
    const [queued] = await rows(w.t);
    await w.t.action(internal.notificationEmails.send, {
      notificationId: queued._id,
    });
    const [first] = await rows(w.t);
    expect(first).toMatchObject({
      status: "RETRYING",
      attempts: 1,
      lastStatusCode: 500,
    });
    expect(first.nextAttemptAt! - first.lastAttemptAt!).toBe(
      EMAIL_RETRY_DELAYS_MS[0],
    );
    expect(sentEmails()).toHaveLength(1);

    fetchMock.mockImplementation(async () => ok());
    await settle(w.t);

    const [last] = await rows(w.t);
    expect(last).toMatchObject({ status: "SENT", attempts: 2 });
    expect(last.nextAttemptAt).toBeUndefined();
    expect(last.lastError).toBeUndefined();
  });

  it("uses the same idempotency key for every retry of one email", async () => {
    const { w } = await queuedApproval();
    fetchMock.mockImplementationOnce(async () => reply(503));

    await settle(w.t);

    const keys = sentEmails().map((e) => e.headers["Idempotency-Key"]);
    expect(keys).toHaveLength(2);
    expect(new Set(keys).size).toBe(1);
  });

  it("gives up after the last retry and keeps the failure", async () => {
    const { w } = await queuedApproval();
    fetchMock.mockImplementation(async () => reply(500, "oops"));

    await settle(w.t);

    expect(sentEmails()).toHaveLength(MAX_EMAIL_ATTEMPTS);
    expect((await rows(w.t))[0]).toMatchObject({
      status: "FAILED",
      attempts: MAX_EMAIL_ATTEMPTS,
      lastStatusCode: 500,
    });
  });

  it("doesn't retry an address Resend refused", async () => {
    const { w } = await queuedApproval();
    fetchMock.mockImplementation(async () => reply(422, "invalid"));

    await settle(w.t);

    expect(sentEmails()).toHaveLength(1);
    expect((await rows(w.t))[0]).toMatchObject({
      status: "FAILED",
      attempts: 1,
    });
  });

  it("fails without trying when email isn't set up, then sends once it is", async () => {
    const { w } = await queuedApproval();
    vi.stubEnv("RESEND_API_KEY", "");

    await settle(w.t);
    expect(fetchMock).not.toHaveBeenCalled();
    const [failed] = await rows(w.t);
    expect(failed.status).toBe("FAILED");
    expect(failed.lastError).toMatch(/RESEND_API_KEY/);

    vi.stubEnv("RESEND_API_KEY", "re_test_key");
    expect(
      await w.t.mutation(internal.notificationEmails.requeueFailed, {}),
    ).toEqual({ requeued: 1, more: false });
    await settle(w.t);

    expect((await rows(w.t))[0]).toMatchObject({
      status: "SENT",
      attempts: 1,
      generation: 1,
    });
    // A new generation, so Resend treats it as a new email.
    expect(sentEmails()[0].headers["Idempotency-Key"]).toContain("-1");
  });

  it("doesn't send the same email twice if the job runs again", async () => {
    const { w } = await queuedApproval();
    await settle(w.t);
    const [row] = await rows(w.t);
    expect(sentEmails()).toHaveLength(1);

    await w.t.action(internal.notificationEmails.send, {
      notificationId: row._id,
    });

    expect(sentEmails()).toHaveLength(1);
    expect((await rows(w.t))[0]).toMatchObject({ status: "SENT", attempts: 1 });
  });

  it("holds no address and no message text", async () => {
    const { w } = await queuedApproval();
    await settle(w.t);

    const stored = JSON.stringify(await rows(w.t));
    expect(stored).not.toContain("@example.test");
    expect(stored).not.toContain("withdrawal");
  });
});

describe("who can be emailed", () => {
  const withEmail = async (email: string) => {
    const { w } = await queuedApproval();
    await w.t.run((ctx) => ctx.db.patch(w.ids.owner, { email }));
    return w;
  };

  it("skips someone with no address", async () => {
    const w = await withEmail("   ");
    await settle(w.t);

    expect(sentEmails()).toHaveLength(0);
    expect((await rows(w.t))[0]).toMatchObject({
      status: "SKIPPED",
      skippedReason: "NO_EMAIL",
    });
  });

  it("skips an address that can't be one", async () => {
    const w = await withEmail("not-an-address");
    await settle(w.t);

    expect(sentEmails()).toHaveLength(0);
    expect((await rows(w.t))[0]).toMatchObject({
      status: "SKIPPED",
      skippedReason: "INVALID_EMAIL",
    });
  });

  it("uses the address the person has when it is sent, not when it was asked for", async () => {
    const w = await withEmail("new-address@example.test");
    await settle(w.t);

    expect(sentEmails().flatMap((e) => e.to)).toEqual([
      "new-address@example.test",
    ]);
  });
});
