/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";
import {
  ORGANIZATION_REVIEW_CHECKS,
  getDocumentSlots,
} from "@gouplift/shared/organization-verification";
import {
  ORG_DECLARATIONS,
  OWNER_MAJORITY,
  OWNER_MINORITY,
} from "./org.fixtures";

// What a verified organization's public page says about its registration, so a
// visitor can see it is real: its type, where it is registered, when GoUplift
// verified it and its registration number. The type and the date are
// GoUplift's own record. The number and the country are what the organization
// typed, so they are public only once a reviewer has confirmed they match the
// certificate, and never for an organization that isn't verified.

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
type T = TestConvex<typeof schema>;

const NOW = Date.parse("2026-12-05T09:00:00Z");
const VERIFIED_AT = Date.parse("2026-11-12T10:00:00Z");
const NUMBER = "CPR/2019/448812";
const OLD_CHECKS = ORGANIZATION_REVIEW_CHECKS.filter(
  (check) => check !== "REGISTRATION_DETAILS_MATCH",
);
// Things that must never reach the public page.
const CONTACT_EMAIL = "secret-contact@wema.example";
const CONTACT_PHONE = "+254700123456";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const user = (authUserId: string, role: Doc<"users">["role"]) =>
      ctx.db.insert("users", {
        authUserId,
        email: `${authUserId}@example.test`,
        displayName: authUserId,
        role,
        isPrivate: false,
        isVerified: false,
        createdAt: NOW,
        updatedAt: NOW,
      });
    return {
      owner: await user("auth_owner", "USER"),
      mod: await user("auth_mod", "MODERATOR"),
      admin: await user("auth_admin", "ADMIN"),
      modMember: await user("auth_modmember", "MODERATOR"),
      outsider: await user("auth_outsider", "USER"),
    };
  });
  const as = (subject: string) => t.withIdentity({ subject });
  return {
    t,
    ids,
    asMod: as("auth_mod"),
    asAdmin: as("auth_admin"),
    asModMember: as("auth_modmember"),
    asOutsider: as("auth_outsider"),
    asNobody: t,
  };
}
type Setup = Awaited<ReturnType<typeof setup>>;

let counter = 0;

// A verified organization, as it stands in the database, with the things that
// must stay private filled in. `confirmed` is whether the reviewer ticked the
// registration check; `extra` overrides anything.
async function verifiedOrg(
  s: Setup,
  extra: Partial<Doc<"organizations">> = {},
  options: { confirmed?: boolean } = {},
) {
  counter += 1;
  return await s.t.run(async (ctx) => {
    const id = await ctx.db.insert("organizations", {
      name: `Wema Centre ${counter}`,
      slug: `wema-centre-${counter}`,
      description: "A children's home in Nairobi.",
      contactEmail: CONTACT_EMAIL,
      contactPhone: CONTACT_PHONE,
      organizationType: "REGISTERED_COMPANY",
      registrationNumber: NUMBER,
      registeredCountry: "KE",
      expectedAmountKes: 750_000,
      verificationStatus: "VERIFIED",
      verifiedAt: VERIFIED_AT,
      verifiedBy: s.ids.mod,
      confirmedChecks:
        options.confirmed === false
          ? [...OLD_CHECKS]
          : [...ORGANIZATION_REVIEW_CHECKS],
      createdBy: s.ids.owner,
      createdAt: NOW - 30 * 86_400_000,
      updatedAt: NOW - 30 * 86_400_000,
      ...extra,
    });
    await ctx.db.insert("organizationMembers", {
      organizationId: id,
      userId: s.ids.owner,
      role: "OWNER",
      joinedAt: NOW - 30 * 86_400_000,
    });
    return id;
  });
}

const slugOf = (t: T, id: Id<"organizations">) =>
  t.run(async (ctx) => (await ctx.db.get(id))!.slug);
const publicPage = async (t: T, id: Id<"organizations">) =>
  t.query(api.organizations.getPublicOrganization, {
    slug: await slugOf(t, id),
  });
const registrationOf = async (t: T, id: Id<"organizations">) =>
  (await publicPage(t, id))?.registration;
const orgOf = (t: T, id: Id<"organizations">) => t.run((ctx) => ctx.db.get(id));
const logOf = (t: T, id: Id<"organizations">) =>
  t.run((ctx) =>
    ctx.db
      .query("adminAuditLog")
      .withIndex("by_organizationId", (q) => q.eq("organizationId", id))
      .collect(),
  );

describe("what a verified organization's page says about it", () => {
  it("shows the type, the country, the number and the date once a reviewer confirmed them", async () => {
    const s = await setup();
    const org = await verifiedOrg(s);
    expect(await registrationOf(s.t, org)).toEqual({
      organizationType: "REGISTERED_COMPANY",
      registrationNumber: NUMBER,
      registeredCountry: "KE",
      verifiedAt: VERIFIED_AT,
    });
  });

  it("shows only the type and the date while the number hasn't been confirmed", async () => {
    const s = await setup();
    const org = await verifiedOrg(s, {}, { confirmed: false });
    expect(await registrationOf(s.t, org)).toEqual({
      organizationType: "REGISTERED_COMPANY",
      registrationNumber: null,
      registeredCountry: null,
      verifiedAt: VERIFIED_AT,
    });
    // Verified before there was a check list at all.
    const bare = await verifiedOrg(s, { confirmedChecks: undefined });
    expect(await registrationOf(s.t, bare)).toMatchObject({
      registrationNumber: null,
      registeredCountry: null,
    });
  });

  it("never shows the number of an organization that isn't verified, whatever was ticked", async () => {
    const s = await setup();
    for (const verificationStatus of [
      "UNVERIFIED",
      "PENDING_REVIEW",
    ] as const) {
      const org = await verifiedOrg(s, { verificationStatus });
      const page = await publicPage(s.t, org);
      expect(page?.registration).toBeNull();
      expect(JSON.stringify(page)).not.toContain(NUMBER);
    }
  });

  it("never shows the number of an 'Other' organization, or one with no type", async () => {
    const s = await setup();
    const other = await verifiedOrg(s, { organizationType: "OTHER" });
    expect(await registrationOf(s.t, other)).toEqual({
      organizationType: null,
      registrationNumber: null,
      registeredCountry: null,
      verifiedAt: VERIFIED_AT,
    });
    const untyped = await verifiedOrg(s, { organizationType: undefined });
    expect(await registrationOf(s.t, untyped)).toMatchObject({
      organizationType: null,
      registrationNumber: null,
    });
    expect(JSON.stringify(await publicPage(s.t, other))).not.toContain(NUMBER);
  });

  it("leaves out a blank number and a country code it doesn't know", async () => {
    const s = await setup();
    const blank = await verifiedOrg(s, { registrationNumber: "   " });
    expect(await registrationOf(s.t, blank)).toMatchObject({
      registrationNumber: null,
      registeredCountry: "KE",
    });
    const odd = await verifiedOrg(s, { registeredCountry: "ZZ" });
    expect(await registrationOf(s.t, odd)).toMatchObject({
      registrationNumber: NUMBER,
      registeredCountry: null,
    });
  });

  it("trims the number and reads a lower-case country code", async () => {
    const s = await setup();
    const org = await verifiedOrg(s, {
      registrationNumber: `  ${NUMBER}  `,
      registeredCountry: "ke",
    });
    expect(await registrationOf(s.t, org)).toMatchObject({
      registrationNumber: NUMBER,
      registeredCountry: "KE",
    });
  });

  it("carries nothing else private: only the listed fields, no contact details", async () => {
    const s = await setup();
    const org = await verifiedOrg(s);
    const page = await publicPage(s.t, org);
    expect(page && Object.keys(page).sort()).toEqual(
      [
        "_id",
        "createdAt",
        "description",
        "heroImageUrl",
        "heroVideoUrl",
        "isVerified",
        "logoUrl",
        "name",
        "registration",
        "slug",
        "website",
      ].sort(),
    );
    expect(page?.registration && Object.keys(page.registration).sort()).toEqual(
      [
        "organizationType",
        "registeredCountry",
        "registrationNumber",
        "verifiedAt",
      ],
    );
    const text = JSON.stringify(page);
    for (const secret of [
      CONTACT_EMAIL,
      CONTACT_PHONE,
      "confirmedChecks",
      "expectedAmountKes",
      "verifiedBy",
    ]) {
      expect(text).not.toContain(secret);
    }
  });

  it("is hidden along with the page when the organization is suspended or rejected", async () => {
    const s = await setup();
    const suspended = await verifiedOrg(s, { isSuspended: true });
    expect(await publicPage(s.t, suspended)).toBeNull();
    const rejected = await verifiedOrg(s, { verificationStatus: "REJECTED" });
    expect(await publicPage(s.t, rejected)).toBeNull();
  });

  it("is not in the lists or the search results", async () => {
    const s = await setup();
    const org = await verifiedOrg(s, { name: "Wema Centre Search" });
    const found = await s.t.query(api.organizations.searchOrganizations, {
      searchTerm: "Wema Centre Search",
    });
    expect(found.map((o) => o._id)).toContain(org);
    for (const result of found) {
      expect(result).not.toHaveProperty("registration");
    }
    expect(JSON.stringify(found)).not.toContain(NUMBER);
  });
});

// ---- Verifying includes the check ----------------------------------------

async function pendingOrg(
  s: Setup,
  type: Doc<"organizations">["organizationType"],
) {
  counter += 1;
  return await s.t.run(async (ctx) => {
    const id = await ctx.db.insert("organizations", {
      name: `Kijani Trust ${counter}`,
      slug: `kijani-trust-${counter}`,
      organizationType: type,
      registrationNumber: NUMBER,
      registeredCountry: ORG_DECLARATIONS.registeredCountry,
      expectedAmountKes: ORG_DECLARATIONS.expectedAmountKes,
      expectedTimeline: ORG_DECLARATIONS.expectedTimeline,
      pepDeclared: false,
      prohibitedActivitiesAcknowledged: true,
      verificationStatus: "PENDING_REVIEW",
      createdBy: s.ids.owner,
      createdAt: NOW,
      updatedAt: NOW,
    });
    await ctx.db.insert("organizationMembers", {
      organizationId: id,
      userId: s.ids.owner,
      role: "OWNER",
      joinedAt: NOW,
    });
    for (const slot of getDocumentSlots(type!).filter((d) => d.required)) {
      const storageId = await ctx.storage.store(
        new Blob([new Uint8Array(64)], { type: "application/pdf" }),
      );
      await ctx.db.insert("organizationDocuments", {
        organizationId: id,
        documentType: slot.documentType,
        storageId,
        fileName: "doc.pdf",
        contentType: "application/pdf",
        size: 64,
        uploadedBy: s.ids.owner,
        reviewStatus: "APPROVED",
        createdAt: NOW,
      });
    }
    for (const owner of [OWNER_MAJORITY, OWNER_MINORITY]) {
      await ctx.db.insert("organizationBeneficialOwners", {
        organizationId: id,
        ...owner,
        addedBy: s.ids.owner,
        createdAt: NOW,
      });
    }
    return id;
  });
}

const verify = (
  who: Setup["asMod"],
  organizationId: Id<"organizations">,
  confirmedChecks: readonly string[] = ORGANIZATION_REVIEW_CHECKS,
) =>
  who.mutation(api.admin.verifyOrganization, {
    organizationId,
    confirmedChecks: [...confirmedChecks],
    pepOutcome: "NOT_PEP",
    behaviour: "LOW",
    complexStructure: false,
    highRiskSector: false,
  } as never);

describe("verifying an organization", () => {
  it("won't verify until the registration details are confirmed too", async () => {
    const s = await setup();
    const org = await pendingOrg(s, "SOCIETY");
    await expect(verify(s.asMod, org, OLD_CHECKS)).rejects.toThrow(
      /registration number/,
    );
    expect((await orgOf(s.t, org))?.verificationStatus).toBe("PENDING_REVIEW");
  });

  it("puts the number, the country and the date on the page once verified", async () => {
    const s = await setup();
    const org = await pendingOrg(s, "SOCIETY");
    await verify(s.asMod, org);
    // The date is when the reviewer verified it, whatever the clock says.
    const verifiedAt = (await orgOf(s.t, org))?.verifiedAt;
    expect(verifiedAt).toBeGreaterThanOrEqual(NOW);
    expect(await registrationOf(s.t, org)).toEqual({
      organizationType: "SOCIETY",
      registrationNumber: NUMBER,
      registeredCountry: "KE",
      verifiedAt,
    });
  });

  it("asks the reviewer to confirm it, the same as the other checks", async () => {
    const s = await setup();
    const org = await pendingOrg(s, "SOCIETY");
    const review = await s.asMod.query(api.admin.getOrganizationForReview, {
      organizationId: org,
    });
    expect(review?.requiredChecks).toContain("REGISTRATION_DETAILS_MATCH");
    expect(review?.registrationNumber).toBe(NUMBER);
  });
});

// ---- For organizations verified before the check existed -------------------

describe("confirming the details of an organization verified earlier", () => {
  it("puts the number and country on the page and keeps the checks it had", async () => {
    const s = await setup();
    const org = await verifiedOrg(s, {}, { confirmed: false });
    expect(await registrationOf(s.t, org)).toMatchObject({
      registrationNumber: null,
    });

    await s.asMod.mutation(api.organizationRegistration.confirmDetails, {
      organizationId: org,
    });

    expect(await registrationOf(s.t, org)).toEqual({
      organizationType: "REGISTERED_COMPANY",
      registrationNumber: NUMBER,
      registeredCountry: "KE",
      verifiedAt: VERIFIED_AT,
    });
    expect((await orgOf(s.t, org))?.confirmedChecks).toEqual([
      ...OLD_CHECKS,
      "REGISTRATION_DETAILS_MATCH",
    ]);
  });

  it("is written to the audit log with the number and who confirmed it", async () => {
    const s = await setup();
    const org = await verifiedOrg(s, {}, { confirmed: false });
    await s.asAdmin.mutation(api.organizationRegistration.confirmDetails, {
      organizationId: org,
    });
    const [entry, ...rest] = await logOf(s.t, org);
    expect(rest).toEqual([]);
    expect(entry).toMatchObject({
      action: "ORGANIZATION_REGISTRATION_CONFIRMED",
      actorId: s.ids.admin,
    });
    expect(entry.note).toContain(NUMBER);
    expect(entry.note).toContain("KE");
  });

  it("works once", async () => {
    const s = await setup();
    const org = await verifiedOrg(s, {}, { confirmed: false });
    await s.asMod.mutation(api.organizationRegistration.confirmDetails, {
      organizationId: org,
    });
    await expect(
      s.asMod.mutation(api.organizationRegistration.confirmDetails, {
        organizationId: org,
      }),
    ).rejects.toThrow(/already confirmed/);
    expect(await logOf(s.t, org)).toHaveLength(1);
  });

  it("is only for a verified organization of a type whose number is shown, with a number", async () => {
    const s = await setup();
    const confirm = (organizationId: Id<"organizations">) =>
      s.asMod.mutation(api.organizationRegistration.confirmDetails, {
        organizationId,
      });

    const pending = await verifiedOrg(
      s,
      { verificationStatus: "PENDING_REVIEW" },
      { confirmed: false },
    );
    await expect(confirm(pending)).rejects.toThrow(/Only a verified/);

    const other = await verifiedOrg(
      s,
      { organizationType: "OTHER" },
      { confirmed: false },
    );
    await expect(confirm(other)).rejects.toThrow(/isn't shown publicly/);

    const untyped = await verifiedOrg(
      s,
      { organizationType: undefined },
      { confirmed: false },
    );
    await expect(confirm(untyped)).rejects.toThrow(/isn't shown publicly/);

    const noNumber = await verifiedOrg(
      s,
      { registrationNumber: undefined },
      { confirmed: false },
    );
    await expect(confirm(noNumber)).rejects.toThrow(/no registration number/);

    for (const org of [pending, other, untyped, noNumber]) {
      expect((await orgOf(s.t, org))?.confirmedChecks).toEqual([...OLD_CHECKS]);
      expect(await logOf(s.t, org)).toEqual([]);
    }
  });

  it("is staff only, and not for staff who belong to the organization", async () => {
    const s = await setup();
    const org = await verifiedOrg(s, {}, { confirmed: false });
    const confirm = (who: { mutation: Setup["asMod"]["mutation"] }) =>
      who.mutation(api.organizationRegistration.confirmDetails, {
        organizationId: org,
      });

    await expect(confirm(s.asNobody)).rejects.toThrow();
    await expect(confirm(s.asOutsider)).rejects.toThrow();

    // A moderator who is a member of it.
    await s.t.run((ctx) =>
      ctx.db.insert("organizationMembers", {
        organizationId: org,
        userId: s.ids.modMember,
        role: "MEMBER",
        joinedAt: NOW,
      }),
    );
    await expect(confirm(s.asModMember)).rejects.toThrow(
      /organization you belong to/,
    );
    // And the staff member who created it.
    await s.t.run((ctx) => ctx.db.patch(org, { createdBy: s.ids.mod }));
    await expect(confirm(s.asMod)).rejects.toThrow(
      /organization you belong to/,
    );

    expect((await orgOf(s.t, org))?.confirmedChecks).toEqual([...OLD_CHECKS]);
    expect(await logOf(s.t, org)).toEqual([]);
  });
});
