/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import type { Doc } from "./_generated/dataModel";

// The real auth component needs a running Better Auth deployment. These tests
// only need `safeGetAuthUser`, so it reads the identity convex-test attaches.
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

const NOW = Date.parse("2026-11-29T06:00:00Z");

async function setup() {
  const t = convexTest(schema, modules);

  const user = (authUserId: string) =>
    t.run((ctx) =>
      ctx.db.insert("users", {
        authUserId,
        email: `${authUserId}@example.test`,
        displayName: authUserId,
        role: "USER",
        isPrivate: false,
        isVerified: false,
        createdAt: NOW,
        updatedAt: NOW,
      }),
    );
  const ownerId = await user("auth_owner");
  await user("auth_stranger");

  return {
    t,
    owner: t.withIdentity({ subject: "auth_owner" }),
    stranger: t.withIdentity({ subject: "auth_stranger" }),
    insert: {
      // Every private detail an organization holds is filled in, so a test can
      // see that none of it comes out.
      organization: (extra: Partial<Doc<"organizations">> = {}) =>
        t.run((ctx) =>
          ctx.db.insert("organizations", {
            name: "Wema Centre",
            slug: "wema-centre",
            description: "A children's home in Nairobi.",
            logoUrl: "https://example.convex.cloud/logo.png",
            website: "https://wemacentre.org",
            contactEmail: "private@wemacentre.org",
            contactPhone: "0712345678",
            registrationNumber: "CBO/1234/2020",
            verificationStatus: "VERIFIED",
            rejectionReason: "a private review note",
            verifiedBy: "staff-member",
            createdBy: ownerId,
            createdAt: NOW,
            updatedAt: NOW,
            ...extra,
          }),
        ),
      fundraiser: (extra: Partial<Doc<"fundraisers">> = {}) =>
        t.run((ctx) =>
          ctx.db.insert("fundraisers", {
            creatorId: ownerId,
            beneficiaryType: "ORGANIZATION",
            title: "Water for Kajiado",
            story: "A story that is long enough to be a story.",
            type: "COMMUNITY_HARAMBEE",
            goalAmount: 100000,
            currency: "KES",
            amountRaised: 0,
            donorCount: 0,
            status: "ACTIVE",
            isPrivate: false,
            isVerified: false,
            createdAt: NOW,
            updatedAt: NOW,
            ...extra,
          }),
        ),
    },
  };
}

describe("fundraiser.getFundraiserOrganization", () => {
  it("gives the organization's public summary and nothing private", async () => {
    const { t, insert } = await setup();
    const organizationId = await insert.organization();
    const fundraiserId = await insert.fundraiser({ organizationId });

    const result = await t.query(api.fundraiser.getFundraiserOrganization, {
      fundraiserId,
    });

    expect(result).toEqual({
      _id: organizationId,
      slug: "wema-centre",
      name: "Wema Centre",
      description: "A children's home in Nairobi.",
      isVerified: true,
      logoUrl: "https://example.convex.cloud/logo.png",
    });
    // Exactly these fields: a field added to the table later stays private.
    expect(Object.keys(result ?? {}).sort()).toEqual([
      "_id",
      "description",
      "isVerified",
      "logoUrl",
      "name",
      "slug",
    ]);
  });

  it("says when the organization isn't verified yet", async () => {
    const { t, insert } = await setup();
    for (const verificationStatus of [
      "UNVERIFIED",
      "PENDING_REVIEW",
    ] as const) {
      const organizationId = await insert.organization({
        slug: verificationStatus.toLowerCase(),
        verificationStatus,
      });
      const fundraiserId = await insert.fundraiser({ organizationId });
      const result = await t.query(api.fundraiser.getFundraiserOrganization, {
        fundraiserId,
      });
      expect(result?.isVerified).toBe(false);
    }
  });

  it("has a null for what isn't set, and a stored logo's address", async () => {
    const { t, insert } = await setup();
    const storageId = await t.run((ctx) =>
      ctx.storage.store(new Blob(["logo"], { type: "image/png" })),
    );
    const stored = await insert.organization({
      slug: "stored",
      description: undefined,
      logoUrl: undefined,
      logoStorageId: storageId,
    });
    const bare = await insert.organization({
      slug: "bare",
      description: undefined,
      logoUrl: undefined,
    });

    const withStored = await t.query(api.fundraiser.getFundraiserOrganization, {
      fundraiserId: await insert.fundraiser({ organizationId: stored }),
    });
    expect(withStored?.description).toBeNull();
    expect(withStored?.logoUrl).toEqual(expect.stringMatching(/^https?:/));

    const withNone = await t.query(api.fundraiser.getFundraiserOrganization, {
      fundraiserId: await insert.fundraiser({ organizationId: bare }),
    });
    expect(withNone).toMatchObject({ description: null, logoUrl: null });
  });

  it("is null for a fundraiser with no organization", async () => {
    const { t, insert } = await setup();
    const fundraiserId = await insert.fundraiser({
      beneficiaryType: "SELF",
    });
    expect(
      await t.query(api.fundraiser.getFundraiserOrganization, { fundraiserId }),
    ).toBeNull();
  });

  it("is null for an organization that was rejected", async () => {
    const { t, insert } = await setup();
    const organizationId = await insert.organization({
      verificationStatus: "REJECTED",
    });
    const fundraiserId = await insert.fundraiser({ organizationId });
    expect(
      await t.query(api.fundraiser.getFundraiserOrganization, { fundraiserId }),
    ).toBeNull();
  });

  it("is null for a fundraiser that isn't there", async () => {
    const { t, insert } = await setup();
    const fundraiserId = await insert.fundraiser();
    await t.run((ctx) => ctx.db.delete(fundraiserId));
    expect(
      await t.query(api.fundraiser.getFundraiserOrganization, { fundraiserId }),
    ).toBeNull();
  });

  it("doesn't give away the organization of a fundraiser the person can't see", async () => {
    const { t, owner, stranger, insert } = await setup();
    const organizationId = await insert.organization();

    for (const extra of [
      { isPrivate: true },
      { isFlagged: true },
      { status: "DRAFT" as const },
    ]) {
      const fundraiserId = await insert.fundraiser({
        organizationId,
        ...extra,
      });
      const args = { fundraiserId };
      // Not signed in, and signed in as somebody else: it isn't there.
      expect(
        await t.query(api.fundraiser.getFundraiserOrganization, args),
      ).toBeNull();
      expect(
        await stranger.query(api.fundraiser.getFundraiserOrganization, args),
      ).toBeNull();
      // Its creator still sees it, with its organization.
      expect(
        await owner.query(api.fundraiser.getFundraiserOrganization, args),
      ).toMatchObject({ slug: "wema-centre" });
    }
  });
});
