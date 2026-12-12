/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api } from "./_generated/api";
import type { Id } from "./_generated/dataModel";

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
const NOW = Date.parse("2026-12-03T09:00:00Z");

// Two organizations. In the first: an owner, an admin and a member. In the
// second: its own owner. Plus someone who belongs to neither.
async function setup() {
  const t = convexTest(schema, modules);
  const ids = await t.run(async (ctx) => {
    const user = (authUserId: string, displayName: string) =>
      ctx.db.insert("users", {
        authUserId,
        email: `${authUserId}@example.test`,
        displayName,
        role: "USER",
        isPrivate: false,
        isVerified: false,
        createdAt: NOW,
        updatedAt: NOW,
      });
    const owner = await user("auth_owner", "Olive Owner");
    const admin = await user("auth_admin", "Ada Admin");
    const member = await user("auth_member", "Mo Member");
    await user("auth_outsider", "Someone Else");
    const owner2 = await user("auth_owner2", "Kim Owner");

    const organization = (name: string, slug: string, createdBy: Id<"users">) =>
      ctx.db.insert("organizations", {
        name,
        slug,
        description: "A children's home in Nairobi.",
        verificationStatus: "VERIFIED",
        createdBy,
        createdAt: NOW,
        updatedAt: NOW,
      });
    const wema = await organization("Wema Centre", "wema-centre", owner);
    const kijani = await organization("Kijani Trust", "kijani-trust", owner2);

    for (const [organizationId, userId, role] of [
      [wema, owner, "OWNER"],
      [wema, admin, "ADMIN"],
      [wema, member, "MEMBER"],
      [kijani, owner2, "OWNER"],
    ] as const) {
      await ctx.db.insert("organizationMembers", {
        organizationId,
        userId,
        role,
        joinedAt: NOW,
      });
    }
    return { wema, kijani };
  });

  const as = (subject: string) => t.withIdentity({ subject });
  return {
    t,
    ids,
    owner: as("auth_owner"),
    admin: as("auth_admin"),
    member: as("auth_member"),
    outsider: as("auth_outsider"),
  };
}

// What decides whether the public page shows "Manage": the role the backend
// reports for the person looking. The dashboard lets in whoever the backend
// finds a membership for, so these two are tested side by side.
describe("getMyMembershipRole", () => {
  it("tells each person their own role", async () => {
    const s = await setup();
    const args = { organizationId: s.ids.wema };
    expect(
      await s.owner.query(api.organizations.getMyMembershipRole, args),
    ).toBe("OWNER");
    expect(
      await s.admin.query(api.organizations.getMyMembershipRole, args),
    ).toBe("ADMIN");
    expect(
      await s.member.query(api.organizations.getMyMembershipRole, args),
    ).toBe("MEMBER");
  });

  it("is null for someone who doesn't belong to the organization", async () => {
    const s = await setup();
    expect(
      await s.outsider.query(api.organizations.getMyMembershipRole, {
        organizationId: s.ids.wema,
      }),
    ).toBeNull();
  });

  it("is null when signed out", async () => {
    const s = await setup();
    expect(
      await s.t.query(api.organizations.getMyMembershipRole, {
        organizationId: s.ids.wema,
      }),
    ).toBeNull();
  });

  it("is about that organization only", async () => {
    const s = await setup();
    // The owner of one organization is nobody at the other.
    expect(
      await s.owner.query(api.organizations.getMyMembershipRole, {
        organizationId: s.ids.kijani,
      }),
    ).toBeNull();
  });

  it("gives a role to exactly the people the dashboard lets in", async () => {
    const s = await setup();
    const people = [s.owner, s.admin, s.member, s.outsider, s.t];
    for (const organization of [
      { id: s.ids.wema, slug: "wema-centre" },
      { id: s.ids.kijani, slug: "kijani-trust" },
    ]) {
      for (const person of people) {
        const role = await person.query(api.organizations.getMyMembershipRole, {
          organizationId: organization.id,
        });
        const dashboard = await person.query(
          api.organizations.getOrganizationBySlug,
          { slug: organization.slug },
        );
        expect(role !== null).toBe(dashboard !== null);
      }
    }
  });
});
