/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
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
type T = TestConvex<typeof schema>;

const START = new Date("2026-11-30T06:00:00Z");
const MINUTE = 60_000;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(START);
});
afterEach(() => {
  vi.useRealTimers();
});

// A verified organization with an owner, an admin and a member; two moderators
// who have nothing to do with it; one moderator who is a member of it; and a
// second organization that a moderator created.
async function setup() {
  const t = convexTest(schema, modules);
  const now = Date.now();

  const ids = await t.run(async (ctx) => {
    const user = (
      authUserId: string,
      role: "USER" | "MODERATOR" | "ADMIN" = "USER",
    ) =>
      ctx.db.insert("users", {
        authUserId,
        email: `${authUserId}@example.test`,
        displayName: authUserId,
        role,
        isPrivate: false,
        isVerified: false,
        createdAt: now,
        updatedAt: now,
      });
    const owner = await user("auth_owner");
    const admin = await user("auth_admin");
    const member = await user("auth_member");
    const mod = await user("auth_mod", "MODERATOR");
    const staffAdmin = await user("auth_staffadmin", "ADMIN");
    const modMember = await user("auth_modmember", "MODERATOR");
    await user("auth_stranger");

    const organization = await ctx.db.insert("organizations", {
      name: "Wema Centre",
      slug: "wema-centre",
      description: "A children's home in Nairobi.",
      website: "https://wemacentre.org/",
      verificationStatus: "VERIFIED",
      createdBy: owner,
      createdAt: now,
      updatedAt: now,
    });
    for (const [userId, role] of [
      [owner, "OWNER"],
      [admin, "ADMIN"],
      [member, "MEMBER"],
      [modMember, "MEMBER"],
    ] as const) {
      await ctx.db.insert("organizationMembers", {
        organizationId: organization,
        userId,
        role,
        joinedAt: now,
      });
    }

    // Created by a moderator, with no membership row (as an older one might be).
    const modsOwnOrganization = await ctx.db.insert("organizations", {
      name: "Mod's Own",
      slug: "mods-own",
      website: "https://modsown.org/",
      verificationStatus: "VERIFIED",
      createdBy: mod,
      createdAt: now,
      updatedAt: now,
    });
    return { owner, admin, mod, staffAdmin, modsOwnOrganization, organization };
  });

  return {
    t,
    organizationId: ids.organization,
    modsOwnOrganizationId: ids.modsOwnOrganization,
    asOwner: t.withIdentity({ subject: "auth_owner" }),
    asAdmin: t.withIdentity({ subject: "auth_admin" }),
    asMember: t.withIdentity({ subject: "auth_member" }),
    asStranger: t.withIdentity({ subject: "auth_stranger" }),
    asMod: t.withIdentity({ subject: "auth_mod" }),
    asStaffAdmin: t.withIdentity({ subject: "auth_staffadmin" }),
    asModMember: t.withIdentity({ subject: "auth_modmember" }),
    ids,
  };
}

type Who = Awaited<ReturnType<typeof setup>>["asOwner"];

async function upload(t: T, who: Who) {
  const storageId = await t.run((ctx) =>
    ctx.storage.store(new Blob([new Uint8Array(4096)], { type: "image/png" })),
  );
  await who.mutation(api.documentUploads.registerDocumentUpload, {
    storageId,
    fileName: "picture",
  });
  return storageId;
}

const row = (t: T, id: Id<"organizations">) => t.run((ctx) => ctx.db.get(id));
const inStorage = (t: T, id: Id<"_storage">) =>
  t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null);
const auditRows = (t: T) =>
  t.run((ctx) => ctx.db.query("adminAuditLog").collect());

type Edit = {
  description?: string;
  website?: string;
  logo?: { action: "set"; storageId: Id<"_storage"> } | { action: "remove" };
  banner?: { action: "set"; storageId: Id<"_storage"> } | { action: "remove" };
};
const edit = (who: Who, organizationId: Id<"organizations">, args: Edit) =>
  who.mutation(api.organizationProfile.updateOrganizationProfile, {
    organizationId,
    ...args,
  });

const clear = (
  who: Pick<Who, "mutation">,
  organizationId: Id<"organizations">,
  fields: Array<"logo" | "banner" | "description" | "website">,
  reason = "The website isn't the organization's own.",
) =>
  who.mutation(api.admin.clearOrganizationProfile, {
    organizationId,
    fields,
    reason,
  });

const checked = (
  who: Pick<Who, "mutation">,
  organizationId: Id<"organizations">,
  seenUpdatedAt: number,
) =>
  who.mutation(api.admin.markOrganizationProfileChecked, {
    organizationId,
    seenUpdatedAt,
  });

const review = (who: Pick<Who, "query">, organizationId: Id<"organizations">) =>
  who.query(api.admin.getOrganizationForReview, { organizationId });

describe("when a verified page is flagged for staff", () => {
  it("flags a new website, with the time of the change", async () => {
    const { asOwner, t, organizationId } = await setup();
    await edit(asOwner, organizationId, { website: "https://example.org" });
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBe(
      START.getTime(),
    );
  });

  it("flags a logo added or replaced, and a banner added or replaced", async () => {
    const { asOwner, asAdmin, t, organizationId } = await setup();
    await edit(asOwner, organizationId, {
      logo: { action: "set", storageId: await upload(t, asOwner) },
    });
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeDefined();

    await t.run((ctx) =>
      ctx.db.patch(organizationId, { profileNeedsLookAt: undefined }),
    );
    await edit(asAdmin, organizationId, {
      logo: { action: "set", storageId: await upload(t, asAdmin) },
    });
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeDefined();

    await t.run((ctx) =>
      ctx.db.patch(organizationId, { profileNeedsLookAt: undefined }),
    );
    await edit(asOwner, organizationId, {
      banner: { action: "set", storageId: await upload(t, asOwner) },
    });
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeDefined();
  });

  it("does not flag a description, or anything being taken away", async () => {
    const { asOwner, t, organizationId } = await setup();
    const logo = await upload(t, asOwner);
    await edit(asOwner, organizationId, {
      logo: { action: "set", storageId: logo },
    });
    await t.run((ctx) =>
      ctx.db.patch(organizationId, { profileNeedsLookAt: undefined }),
    );

    await edit(asOwner, organizationId, { description: "New words." });
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeUndefined();
    await edit(asOwner, organizationId, { description: "" });
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeUndefined();
    await edit(asOwner, organizationId, { website: "" });
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeUndefined();
    await edit(asOwner, organizationId, { logo: { action: "remove" } });
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeUndefined();
  });

  it("does not flag a save that changed nothing", async () => {
    const { asOwner, t, organizationId } = await setup();
    await edit(asOwner, organizationId, { website: "https://wemacentre.org" });
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeUndefined();
  });

  it("keeps the time of the first unchecked change when there are more", async () => {
    const { asOwner, t, organizationId } = await setup();
    await edit(asOwner, organizationId, { website: "https://one.example.org" });
    vi.setSystemTime(new Date(START.getTime() + 30 * MINUTE));
    await edit(asOwner, organizationId, { website: "https://two.example.org" });
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBe(
      START.getTime(),
    );
  });

  it("does not flag an organization that isn't verified yet", async () => {
    const { asOwner, t, organizationId } = await setup();
    for (const verificationStatus of [
      "UNVERIFIED",
      "PENDING_REVIEW",
      "REJECTED",
    ] as const) {
      await t.run((ctx) =>
        ctx.db.patch(organizationId, { verificationStatus }),
      );
      await edit(asOwner, organizationId, {
        website: `https://${verificationStatus.toLowerCase()}.example.org`,
      });
      expect(
        (await row(t, organizationId))?.profileNeedsLookAt,
      ).toBeUndefined();
    }
  });
});

describe("clearing something from a page", () => {
  it("takes the website off, keeps the reason for the owner and writes the record", async () => {
    const { asOwner, asMod, t, organizationId, ids } = await setup();
    await edit(asOwner, organizationId, {
      website: "https://scam.example.org",
    });
    vi.setSystemTime(new Date(START.getTime() + 5 * MINUTE));

    await clear(asMod, organizationId, ["website"]);

    const org = await row(t, organizationId);
    expect(org?.website).toBeUndefined();
    // The description, which wasn't named, is as it was.
    expect(org?.description).toBe("A children's home in Nairobi.");
    expect(org?.profileNotice).toEqual({
      at: START.getTime() + 5 * MINUTE,
      fields: ["website"],
      reason: "The website isn't the organization's own.",
    });
    // Having acted on the page counts as having checked it.
    expect(org?.profileNeedsLookAt).toBeUndefined();

    const rows = (await auditRows(t)).filter(
      (entry) => entry.action === "ORGANIZATION_PROFILE_CLEARED",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorId: ids.mod,
      organizationId,
      note: "Cleared the website. Reason: The website isn't the organization's own.",
    });
  });

  it("deletes the pictures it clears, and names them in the order the page shows them", async () => {
    const { asOwner, asStaffAdmin, t, organizationId } = await setup();
    const logo = await upload(t, asOwner);
    const banner = await upload(t, asOwner);
    await edit(asOwner, organizationId, {
      logo: { action: "set", storageId: logo },
      banner: { action: "set", storageId: banner },
    });

    // Asked for out of order, and one twice.
    await clear(asStaffAdmin, organizationId, ["banner", "logo", "banner"]);

    const org = await row(t, organizationId);
    expect(org?.logoStorageId).toBeUndefined();
    expect(org?.heroImageStorageId).toBeUndefined();
    expect(org?.profileNotice?.fields).toEqual(["logo", "banner"]);
    expect(await inStorage(t, logo)).toBe(false);
    expect(await inStorage(t, banner)).toBe(false);
    expect((await auditRows(t)).at(-1)?.note).toMatch(
      /^Cleared the logo and banner\./,
    );
  });

  it("clears a link set by hand before uploads existed, and a description", async () => {
    const { asMod, t, organizationId } = await setup();
    await t.run((ctx) =>
      ctx.db.patch(organizationId, {
        logoUrl: "https://cdn.example.org/logo.png",
        heroImageUrl: "https://cdn.example.org/banner.png",
      }),
    );
    await clear(asMod, organizationId, ["logo", "banner", "description"]);

    const org = await row(t, organizationId);
    expect(org?.logoUrl).toBeUndefined();
    expect(org?.heroImageUrl).toBeUndefined();
    expect(org?.description).toBeUndefined();
    expect(org?.profileNotice?.fields).toEqual([
      "logo",
      "banner",
      "description",
    ]);
  });

  it("works on a page whatever the organization's status", async () => {
    const { asMod, t, organizationId } = await setup();
    await t.run((ctx) =>
      ctx.db.patch(organizationId, { verificationStatus: "PENDING_REVIEW" }),
    );
    await clear(asMod, organizationId, ["website"]);
    expect((await row(t, organizationId))?.website).toBeUndefined();
  });

  it("needs a reason, and says why", async () => {
    const { asMod, t, organizationId } = await setup();
    for (const reason of ["", "   ", "too short"]) {
      await expect(
        clear(asMod, organizationId, ["website"], reason),
      ).rejects.toThrow(/Tell the organization why/);
    }
    await expect(
      clear(asMod, organizationId, ["website"], "x".repeat(1001)),
    ).rejects.toThrow(/under 1000 characters/);
    const org = await row(t, organizationId);
    expect(org?.website).toBe("https://wemacentre.org/");
    expect(org?.profileNotice).toBeUndefined();
    expect(await auditRows(t)).toHaveLength(0);
  });

  it("needs something to clear, and something that is there", async () => {
    const { asMod, t, organizationId } = await setup();
    await expect(clear(asMod, organizationId, [])).rejects.toThrow(
      /Choose what to clear/,
    );
    // No logo or banner has been set.
    await expect(
      clear(asMod, organizationId, ["logo", "banner"]),
    ).rejects.toThrow(/nothing to clear/);
    expect(await auditRows(t)).toHaveLength(0);
  });

  it("leaves the flag in place when it refuses", async () => {
    const { asOwner, asMod, t, organizationId } = await setup();
    await edit(asOwner, organizationId, {
      website: "https://other.example.org",
    });
    await expect(
      clear(asMod, organizationId, ["website"], "short"),
    ).rejects.toThrow();
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeDefined();
  });

  it("only clears what was named", async () => {
    const { asOwner, asMod, t, organizationId } = await setup();
    const logo = await upload(t, asOwner);
    await edit(asOwner, organizationId, {
      logo: { action: "set", storageId: logo },
    });
    await clear(asMod, organizationId, ["website"]);
    const org = await row(t, organizationId);
    expect(org?.logoStorageId).toBe(logo);
    expect(await inStorage(t, logo)).toBe(true);
  });

  it("is for staff, and not for the owner, a stranger or someone signed out", async () => {
    const { asOwner, asAdmin, asMember, asStranger, t, organizationId } =
      await setup();
    for (const who of [t, asStranger, asOwner, asAdmin, asMember]) {
      await expect(clear(who, organizationId, ["website"])).rejects.toThrow();
    }
    expect((await row(t, organizationId))?.website).toBe(
      "https://wemacentre.org/",
    );
    expect(await auditRows(t)).toHaveLength(0);
  });

  it("is not for staff who belong to the organization, or created it", async () => {
    const { asModMember, asMod, t, organizationId, modsOwnOrganizationId } =
      await setup();
    // A moderator who is one of its members.
    await expect(
      clear(asModMember, organizationId, ["website"]),
    ).rejects.toThrow(/you belong to/);
    // A moderator who created an organization, with no membership row.
    await expect(
      clear(asMod, modsOwnOrganizationId, ["website"]),
    ).rejects.toThrow(/you belong to/);
    expect((await row(t, organizationId))?.website).toBe(
      "https://wemacentre.org/",
    );
    expect((await row(t, modsOwnOrganizationId))?.website).toBe(
      "https://modsown.org/",
    );
  });

  it("fails for an organization that doesn't exist", async () => {
    const { asMod, t, organizationId } = await setup();
    await t.run((ctx) => ctx.db.delete(organizationId));
    await expect(clear(asMod, organizationId, ["website"])).rejects.toThrow(
      /not found/,
    );
  });
});

describe("what the owner is told", () => {
  const readEdit = (who: Pick<Who, "query">) =>
    who.query(api.organizationProfile.getOrganizationProfileForEdit, {
      slug: "wema-centre",
    });

  it("is the reason, for the owner and an admin but not a plain member", async () => {
    const { asOwner, asAdmin, asMember, asMod, organizationId } = await setup();
    await clear(asMod, organizationId, ["website"], "That site sells pills.");

    for (const who of [asOwner, asAdmin]) {
      expect((await readEdit(who))?.notice).toMatchObject({
        fields: ["website"],
        reason: "That site sells pills.",
      });
    }
    expect((await readEdit(asMember))?.notice).toBeNull();
  });

  it("is nothing until something is cleared", async () => {
    const { asOwner } = await setup();
    expect((await readEdit(asOwner))?.notice).toBeNull();
  });

  it("goes when the owner dismisses it, and when they save a change", async () => {
    const { asOwner, asAdmin, asMod, t, organizationId } = await setup();
    await clear(asMod, organizationId, ["website"]);
    await asOwner.mutation(api.organizationProfile.dismissProfileNotice, {
      organizationId,
    });
    expect((await readEdit(asOwner))?.notice).toBeNull();

    await clear(asMod, organizationId, ["description"]);
    expect((await readEdit(asOwner))?.notice).not.toBeNull();
    await edit(asAdmin, organizationId, { description: "Back again." });
    expect((await row(t, organizationId))?.profileNotice).toBeUndefined();
  });

  it("stays when a save changes nothing", async () => {
    const { asOwner, asMod, t, organizationId } = await setup();
    await clear(asMod, organizationId, ["website"]);
    await edit(asOwner, organizationId, { website: "" });
    expect((await row(t, organizationId))?.profileNotice).toBeDefined();
  });

  it("can only be dismissed by the owner or an admin", async () => {
    const { asMember, asStranger, asMod, t, organizationId } = await setup();
    await clear(asMod, organizationId, ["website"]);
    for (const who of [t, asStranger, asMember, asMod]) {
      await expect(
        who.mutation(api.organizationProfile.dismissProfileNotice, {
          organizationId,
        }),
      ).rejects.toThrow(/owner or an admin/);
    }
    expect((await row(t, organizationId))?.profileNotice).toBeDefined();
  });

  it("is raised again when the owner puts the website back", async () => {
    const { asOwner, asMod, t, organizationId } = await setup();
    await clear(asMod, organizationId, ["website"]);
    await edit(asOwner, organizationId, {
      website: "https://scam.example.org",
    });
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeDefined();
  });
});

describe("marking a page as checked", () => {
  it("takes it out of the count and writes the record", async () => {
    const { asOwner, asMod, t, organizationId, ids } = await setup();
    await edit(asOwner, organizationId, {
      website: "https://other.example.org",
    });
    const updatedAt = (await row(t, organizationId))?.updatedAt ?? 0;

    await checked(asMod, organizationId, updatedAt);

    const org = await row(t, organizationId);
    expect(org?.profileNeedsLookAt).toBeUndefined();
    // Nothing was taken off the page.
    expect(org?.website).toBe("https://other.example.org/");
    expect(org?.profileNotice).toBeUndefined();
    const rows = (await auditRows(t)).filter(
      (entry) => entry.action === "ORGANIZATION_PROFILE_CHECKED",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ actorId: ids.mod, organizationId });
  });

  it("refuses when the page changed after the reviewer opened it", async () => {
    const { asOwner, asMod, t, organizationId } = await setup();
    await edit(asOwner, organizationId, { website: "https://one.example.org" });
    const seen = (await row(t, organizationId))?.updatedAt ?? 0;

    vi.setSystemTime(new Date(START.getTime() + MINUTE));
    await edit(asOwner, organizationId, { website: "https://two.example.org" });

    await expect(checked(asMod, organizationId, seen)).rejects.toThrow(
      /changed after you opened it/,
    );
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeDefined();
    expect(
      (await auditRows(t)).filter(
        (e) => e.action === "ORGANIZATION_PROFILE_CHECKED",
      ),
    ).toHaveLength(0);
  });

  it("does nothing, quietly, when someone already checked it", async () => {
    const { asOwner, asMod, asStaffAdmin, t, organizationId } = await setup();
    await edit(asOwner, organizationId, {
      website: "https://other.example.org",
    });
    const seen = (await row(t, organizationId))?.updatedAt ?? 0;
    await checked(asMod, organizationId, seen);
    await checked(asStaffAdmin, organizationId, seen);
    expect(
      (await auditRows(t)).filter(
        (e) => e.action === "ORGANIZATION_PROFILE_CHECKED",
      ),
    ).toHaveLength(1);
  });

  it("is for staff who don't belong to the organization", async () => {
    const {
      asOwner,
      asAdmin,
      asStranger,
      asModMember,
      asMod,
      t,
      organizationId,
      modsOwnOrganizationId,
    } = await setup();
    await edit(asOwner, organizationId, {
      website: "https://other.example.org",
    });
    const seen = (await row(t, organizationId))?.updatedAt ?? 0;

    for (const who of [t, asStranger, asOwner, asAdmin]) {
      await expect(checked(who, organizationId, seen)).rejects.toThrow();
    }
    await expect(checked(asModMember, organizationId, seen)).rejects.toThrow(
      /you belong to/,
    );
    await expect(checked(asMod, modsOwnOrganizationId, 0)).rejects.toThrow(
      /you belong to/,
    );
    expect((await row(t, organizationId))?.profileNeedsLookAt).toBeDefined();
  });
});

describe("what staff see", () => {
  it("counts the pages that changed and drops one when it is checked or cleared", async () => {
    const { asOwner, asMod, asStaffAdmin, t, organizationId } = await setup();
    const count = async () =>
      (await asMod.query(api.admin.getAttentionCounts, {}))
        .organizationPagesChanged;

    expect(await count()).toEqual({ count: 0, capped: false });

    await edit(asOwner, organizationId, {
      website: "https://other.example.org",
    });
    expect(await count()).toEqual({ count: 1, capped: false });

    // A second organization, flagged the same way.
    const second = await t.run(async (ctx) => {
      const id = await ctx.db.insert("organizations", {
        name: "Second",
        slug: "second",
        website: "https://second.org/",
        verificationStatus: "VERIFIED",
        createdBy: (await ctx.db.query("users").first())!._id,
        createdAt: Date.now(),
        updatedAt: Date.now(),
        profileNeedsLookAt: Date.now(),
      });
      return id;
    });
    expect(await count()).toEqual({ count: 2, capped: false });

    await clear(asStaffAdmin, second, ["website"]);
    expect(await count()).toEqual({ count: 1, capped: false });

    const seen = (await row(t, organizationId))?.updatedAt ?? 0;
    await checked(asMod, organizationId, seen);
    expect(await count()).toEqual({ count: 0, capped: false });
  });

  it("keeps the count to staff", async () => {
    const { asOwner, asStranger, t } = await setup();
    for (const who of [t, asStranger, asOwner]) {
      await expect(
        who.query(api.admin.getAttentionCounts, {}),
      ).rejects.toThrow();
    }
  });

  it("lists the pages that changed, oldest first, with what changed", async () => {
    const { asOwner, asMod, t, organizationId, modsOwnOrganizationId } =
      await setup();
    const list = () =>
      asMod.query(api.admin.listOrganizationsWithChangedPages, {});
    expect(await list()).toEqual([]);

    await edit(asOwner, organizationId, { website: "https://one.example.org" });
    vi.setSystemTime(new Date(START.getTime() + MINUTE));
    await edit(asOwner, organizationId, {
      description: "New words.",
      website: "https://two.example.org",
    });

    const rows = await list();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      _id: organizationId,
      name: "Wema Centre",
      slug: "wema-centre",
      ownerName: "auth_owner",
      changedAt: START.getTime(),
      changes: [
        "website set to https://one.example.org/",
        "description updated, website set to https://two.example.org/",
      ],
    });

    // A page that changed earlier comes first, whichever was saved last.
    const earlier = START.getTime() - 3 * 24 * 60 * MINUTE;
    await t.run((ctx) =>
      ctx.db.patch(modsOwnOrganizationId, { profileNeedsLookAt: earlier }),
    );
    const both = await list();
    expect(both.map((row) => row.name)).toEqual(["Mod's Own", "Wema Centre"]);
    expect(both[0]).toMatchObject({ changedAt: earlier, changes: [] });
  });

  it("keeps the list to staff", async () => {
    const { asOwner, asStranger, t, organizationId } = await setup();
    await edit(asOwner, organizationId, { website: "https://one.example.org" });
    for (const who of [t, asStranger, asOwner]) {
      expect(
        await who.query(api.admin.listOrganizationsWithChangedPages, {}),
      ).toEqual([]);
    }
  });

  it("shows the review page what the public page shows and what changed", async () => {
    const { asOwner, asMod, asModMember, t, organizationId } = await setup();
    const logo = await upload(t, asOwner);
    await edit(asOwner, organizationId, {
      logo: { action: "set", storageId: logo },
      website: "https://one.example.org",
    });

    const seen = await review(asMod, organizationId);
    expect(seen?.publicPage).toMatchObject({
      needsLookAt: (await row(t, organizationId))?.profileNeedsLookAt,
      websiteLink: "https://one.example.org/",
      bannerUrl: null,
      notice: null,
      canModerate: true,
      changes: [
        {
          actorName: "auth_owner",
          note: "website set to https://one.example.org/, logo added",
        },
      ],
    });
    expect(seen?.publicPage.logoUrl).toBeTruthy();
    expect(seen?.publicPage.updatedAt).toBe(
      (await row(t, organizationId))?.updatedAt,
    );

    // Their own organization: the page is shown, but they can't act on it.
    expect(
      (await review(asModMember, organizationId))?.publicPage.canModerate,
    ).toBe(false);
  });

  it("shows what was cleared and why until the owner answers", async () => {
    const { asMod, organizationId } = await setup();
    await clear(asMod, organizationId, ["website"], "That site sells pills.");
    const seen = await review(asMod, organizationId);
    expect(seen?.publicPage.notice).toMatchObject({
      fields: ["website"],
      reason: "That site sells pills.",
    });
    expect(seen?.publicPage.needsLookAt).toBeNull();
    expect(seen?.history[0]).toMatchObject({
      action: "ORGANIZATION_PROFILE_CLEARED",
    });
  });

  it("shows the review page to staff only", async () => {
    const { asOwner, asStranger, t, organizationId } = await setup();
    for (const who of [t, asStranger, asOwner]) {
      expect(await review(who, organizationId)).toBeNull();
    }
  });
});
