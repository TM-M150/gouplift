/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { beforeEach, afterEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import type { Doc, Id } from "./_generated/dataModel";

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

const MB = 1024 * 1024;

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-11-30T06:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const t = convexTest(schema, modules);
  const now = Date.now();

  const ids = await t.run(async (ctx) => {
    const user = (authUserId: string) =>
      ctx.db.insert("users", {
        authUserId,
        email: `${authUserId}@example.test`,
        displayName: authUserId,
        role: "USER",
        isPrivate: false,
        isVerified: false,
        createdAt: now,
        updatedAt: now,
      });
    const owner = await user("auth_owner");
    const admin = await user("auth_admin");
    const member = await user("auth_member");
    await user("auth_stranger");

    const organization = await ctx.db.insert("organizations", {
      name: "Wema Centre",
      slug: "wema-centre",
      description: "A children's home in Nairobi.",
      website: "https://wemacentre.org/",
      registrationNumber: "CPR/2020/123456",
      contactEmail: "private@wemacentre.org",
      verificationStatus: "VERIFIED",
      createdBy: owner,
      createdAt: now,
      updatedAt: now,
    });
    for (const [userId, role] of [
      [owner, "OWNER"],
      [admin, "ADMIN"],
      [member, "MEMBER"],
    ] as const) {
      await ctx.db.insert("organizationMembers", {
        organizationId: organization,
        userId,
        role,
        joinedAt: now,
      });
    }
    return { owner, admin, member, organization };
  });

  return {
    t,
    organizationId: ids.organization,
    asOwner: t.withIdentity({ subject: "auth_owner" }),
    asAdmin: t.withIdentity({ subject: "auth_admin" }),
    asMember: t.withIdentity({ subject: "auth_member" }),
    asStranger: t.withIdentity({ subject: "auth_stranger" }),
    ids,
  };
}

type Who = Awaited<ReturnType<typeof setup>>["asOwner"];

/** Puts a file in storage the way an upload does, and registers it for `who` as the page does. */
async function upload(
  t: T,
  who: Who,
  opts: { type?: string; bytes?: number; register?: boolean } = {},
) {
  const { type = "image/png", bytes = 4096, register = true } = opts;
  const storageId = await t.run((ctx) =>
    ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })),
  );
  if (register) {
    await who.mutation(api.documentUploads.registerDocumentUpload, {
      storageId,
      fileName: "picture",
    });
  }
  return storageId;
}

const organizationRow = (t: T, id: Id<"organizations">) =>
  t.run((ctx) => ctx.db.get(id));
const inStorage = (t: T, id: Id<"_storage">) =>
  t.run(async (ctx) => (await ctx.db.system.get("_storage", id)) !== null);
const pendingRows = (t: T) =>
  t.run((ctx) => ctx.db.query("pendingUploads").collect());
const auditRows = (t: T) =>
  t.run((ctx) => ctx.db.query("adminAuditLog").collect());

describe("who may change an organization's public profile", () => {
  it("is not for someone who isn't signed in", async () => {
    const { t, organizationId } = await setup();
    await expect(
      t.mutation(api.organizationProfile.updateOrganizationProfile, {
        organizationId,
        description: "Hello",
      }),
    ).rejects.toThrow(/owner or an admin/);
  });

  it("is not for someone who isn't a member", async () => {
    const { asStranger, organizationId } = await setup();
    await expect(
      asStranger.mutation(api.organizationProfile.updateOrganizationProfile, {
        organizationId,
        description: "Hello",
      }),
    ).rejects.toThrow(/owner or an admin/);
  });

  it("is not for a plain member", async () => {
    const { asMember, t, organizationId } = await setup();
    await expect(
      asMember.mutation(api.organizationProfile.updateOrganizationProfile, {
        organizationId,
        description: "Hello",
      }),
    ).rejects.toThrow(/owner or an admin/);
    expect((await organizationRow(t, organizationId))?.description).toBe(
      "A children's home in Nairobi.",
    );
  });

  it("is for the owner and for an admin", async () => {
    const { asOwner, asAdmin, t, organizationId } = await setup();
    await asOwner.mutation(api.organizationProfile.updateOrganizationProfile, {
      organizationId,
      description: "By the owner.",
    });
    expect((await organizationRow(t, organizationId))?.description).toBe(
      "By the owner.",
    );
    await asAdmin.mutation(api.organizationProfile.updateOrganizationProfile, {
      organizationId,
      description: "By an admin.",
    });
    expect((await organizationRow(t, organizationId))?.description).toBe(
      "By an admin.",
    );
  });

  it("never changes what was verified", async () => {
    const { asOwner, t, organizationId } = await setup();
    const before = (await organizationRow(
      t,
      organizationId,
    )) as Doc<"organizations">;
    await asOwner.mutation(api.organizationProfile.updateOrganizationProfile, {
      organizationId,
      description: "New words.",
      website: "https://example.org",
    });
    const after = (await organizationRow(
      t,
      organizationId,
    )) as Doc<"organizations">;
    for (const field of [
      "name",
      "slug",
      "registrationNumber",
      "contactEmail",
      "verificationStatus",
      "createdBy",
    ] as const) {
      expect(after[field]).toEqual(before[field]);
    }
  });
});

describe("the description and the website", () => {
  const update = (
    who: Who,
    organizationId: Id<"organizations">,
    args: { description?: string; website?: string },
  ) =>
    who.mutation(api.organizationProfile.updateOrganizationProfile, {
      organizationId,
      ...args,
    });

  it("tidies the description and leaves out what wasn't sent", async () => {
    const { asOwner, t, organizationId } = await setup();
    await update(asOwner, organizationId, {
      description: "  We run a home.\r\n\r\n\r\n\r\nCome and visit.  ",
    });
    const org = await organizationRow(t, organizationId);
    expect(org?.description).toBe("We run a home.\n\nCome and visit.");
    // The website wasn't in the call, so it is as it was.
    expect(org?.website).toBe("https://wemacentre.org/");
  });

  it("removes the description when it is blank", async () => {
    const { asOwner, t, organizationId } = await setup();
    await update(asOwner, organizationId, { description: "   " });
    expect(
      (await organizationRow(t, organizationId))?.description,
    ).toBeUndefined();
  });

  it("refuses a description that is too long", async () => {
    const { asOwner, t, organizationId } = await setup();
    await expect(
      update(asOwner, organizationId, { description: "a".repeat(2001) }),
    ).rejects.toThrow(/under 2000 characters/);
    expect((await organizationRow(t, organizationId))?.description).toBe(
      "A children's home in Nairobi.",
    );
  });

  it("accepts a website typed without https:// and saves it as a link", async () => {
    const { asOwner, t, organizationId } = await setup();
    await update(asOwner, organizationId, { website: "www.wema.or.ke/about" });
    expect((await organizationRow(t, organizationId))?.website).toBe(
      "https://www.wema.or.ke/about",
    );
  });

  it("removes the website when it is blank", async () => {
    const { asOwner, t, organizationId } = await setup();
    await update(asOwner, organizationId, { website: "" });
    expect((await organizationRow(t, organizationId))?.website).toBeUndefined();
  });

  it.each([
    "javascript:alert(1)",
    "mailto:info@wema.org",
    "ftp://wema.org",
    "https://user:secret@wema.org",
    "not a website",
    "localhost",
    "https://",
  ])("refuses %s as a website", async (website) => {
    const { asOwner, t, organizationId } = await setup();
    await expect(update(asOwner, organizationId, { website })).rejects.toThrow(
      /valid website/,
    );
    expect((await organizationRow(t, organizationId))?.website).toBe(
      "https://wemacentre.org/",
    );
  });

  it("isn't blocked by an old website that wouldn't pass today, when only the description changes", async () => {
    const { asOwner, t, organizationId } = await setup();
    await t.run((ctx) => ctx.db.patch(organizationId, { website: "wema" }));
    await update(asOwner, organizationId, { description: "Still works." });
    const org = await organizationRow(t, organizationId);
    expect(org?.description).toBe("Still works.");
    expect(org?.website).toBe("wema");
  });
});

describe("the logo and the banner", () => {
  const save = (
    who: Who,
    organizationId: Id<"organizations">,
    args: {
      logo?:
        { action: "set"; storageId: Id<"_storage"> } | { action: "remove" };
      banner?:
        { action: "set"; storageId: Id<"_storage"> } | { action: "remove" };
      website?: string;
    },
  ) =>
    who.mutation(api.organizationProfile.updateOrganizationProfile, {
      organizationId,
      ...args,
    });

  it("saves an uploaded logo and banner, and the public page shows them", async () => {
    const { asOwner, t, organizationId } = await setup();
    const logo = await upload(t, asOwner);
    const banner = await upload(t, asOwner, {
      type: "image/jpeg",
      bytes: 3 * MB,
    });

    await save(asOwner, organizationId, {
      logo: { action: "set", storageId: logo },
      banner: { action: "set", storageId: banner },
    });

    const org = await organizationRow(t, organizationId);
    expect(org?.logoStorageId).toBe(logo);
    expect(org?.heroImageStorageId).toBe(banner);

    const shown = await t.query(api.organizations.getPublicOrganization, {
      slug: "wema-centre",
    });
    expect(shown?.logoUrl).toBeTruthy();
    expect(shown?.heroImageUrl).toBeTruthy();

    // They belong to the organization now, so nothing is left to clean up.
    expect(await pendingRows(t)).toHaveLength(0);
  });

  it("deletes the old file when a logo is replaced, and an old link gives way", async () => {
    const { asOwner, t, organizationId } = await setup();
    const first = await upload(t, asOwner);
    await save(asOwner, organizationId, {
      logo: { action: "set", storageId: first },
    });
    await t.run((ctx) =>
      ctx.db.patch(organizationId, { logoUrl: "https://example.com/old.png" }),
    );

    const second = await upload(t, asOwner, { type: "image/webp" });
    await save(asOwner, organizationId, {
      logo: { action: "set", storageId: second },
    });

    const org = await organizationRow(t, organizationId);
    expect(org?.logoStorageId).toBe(second);
    expect(org?.logoUrl).toBeUndefined();
    expect(await inStorage(t, first)).toBe(false);
    expect(await inStorage(t, second)).toBe(true);
  });

  it("removes a logo and its file", async () => {
    const { asOwner, t, organizationId } = await setup();
    const logo = await upload(t, asOwner);
    await save(asOwner, organizationId, {
      logo: { action: "set", storageId: logo },
    });

    await save(asOwner, organizationId, { logo: { action: "remove" } });

    const org = await organizationRow(t, organizationId);
    expect(org?.logoStorageId).toBeUndefined();
    expect(org?.logoUrl).toBeUndefined();
    expect(await inStorage(t, logo)).toBe(false);
  });

  it("removes a logo that was only ever a link", async () => {
    const { asOwner, t, organizationId } = await setup();
    await t.run((ctx) =>
      ctx.db.patch(organizationId, { logoUrl: "https://example.com/old.png" }),
    );
    await save(asOwner, organizationId, { logo: { action: "remove" } });
    expect((await organizationRow(t, organizationId))?.logoUrl).toBeUndefined();
  });

  it("leaves the banner alone when only the logo is sent", async () => {
    const { asOwner, t, organizationId } = await setup();
    const banner = await upload(t, asOwner);
    await save(asOwner, organizationId, {
      banner: { action: "set", storageId: banner },
    });
    const logo = await upload(t, asOwner);
    await save(asOwner, organizationId, {
      logo: { action: "set", storageId: logo },
    });
    expect((await organizationRow(t, organizationId))?.heroImageStorageId).toBe(
      banner,
    );
  });

  it("refuses a file that isn't a picture the person registered", async () => {
    const { asOwner, asAdmin, t, organizationId } = await setup();

    // Never registered at all.
    const loose = await upload(t, asOwner, { register: false });
    await expect(
      save(asOwner, organizationId, {
        logo: { action: "set", storageId: loose },
      }),
    ).rejects.toThrow(/wasn't uploaded properly/);

    // Registered by somebody else.
    const theirs = await upload(t, asAdmin);
    await expect(
      save(asOwner, organizationId, {
        logo: { action: "set", storageId: theirs },
      }),
    ).rejects.toThrow(/wasn't uploaded properly/);

    expect(
      (await organizationRow(t, organizationId))?.logoStorageId,
    ).toBeUndefined();
  });

  it("refuses a PDF, which is fine as a verification document but is not a logo", async () => {
    const { asOwner, t, organizationId } = await setup();
    const pdf = await upload(t, asOwner, { type: "application/pdf" });
    // It was registered: the upload pipeline accepts documents too.
    expect(await pendingRows(t)).toHaveLength(1);

    await expect(
      save(asOwner, organizationId, {
        logo: { action: "set", storageId: pdf },
      }),
    ).rejects.toThrow(/logo must be a JPG, PNG or WebP/);
    await expect(
      save(asOwner, organizationId, {
        banner: { action: "set", storageId: pdf },
      }),
    ).rejects.toThrow(/banner must be a JPG, PNG or WebP/);
    expect(
      (await organizationRow(t, organizationId))?.logoStorageId,
    ).toBeUndefined();
  });

  it("never lets an SVG or a GIF be uploaded at all", async () => {
    const { asOwner, t, organizationId } = await setup();
    for (const type of ["image/svg+xml", "image/gif"]) {
      const storageId = await upload(t, asOwner, { type });
      // Registering deletes a file the pipeline doesn't accept.
      expect(await inStorage(t, storageId)).toBe(false);
      await expect(
        save(asOwner, organizationId, { logo: { action: "set", storageId } }),
      ).rejects.toThrow(/wasn't uploaded properly/);
    }
    expect(await pendingRows(t)).toHaveLength(0);
  });

  it("keeps a logo to 2 MB and a banner to 5 MB", async () => {
    const { asOwner, t, organizationId } = await setup();

    const bigLogo = await upload(t, asOwner, { bytes: 3 * MB });
    await expect(
      save(asOwner, organizationId, {
        logo: { action: "set", storageId: bigLogo },
      }),
    ).rejects.toThrow(/logo is larger than 2 MB/);

    const bigBanner = await upload(t, asOwner, { bytes: 6 * MB });
    await expect(
      save(asOwner, organizationId, {
        banner: { action: "set", storageId: bigBanner },
      }),
    ).rejects.toThrow(/banner is larger than 5 MB/);

    const fine = await upload(t, asOwner, { bytes: 4 * MB });
    await save(asOwner, organizationId, {
      banner: { action: "set", storageId: fine },
    });
  });

  it("does not let one file be both the logo and the banner", async () => {
    const { asOwner, t, organizationId } = await setup();
    const storageId = await upload(t, asOwner);
    await expect(
      save(asOwner, organizationId, {
        logo: { action: "set", storageId },
        banner: { action: "set", storageId },
      }),
    ).rejects.toThrow(/wasn't uploaded properly/);
  });

  it("changes nothing at all when one part of the save is refused", async () => {
    const { asOwner, t, organizationId } = await setup();
    const logo = await upload(t, asOwner);
    await expect(
      save(asOwner, organizationId, {
        logo: { action: "set", storageId: logo },
        website: "javascript:alert(1)",
      }),
    ).rejects.toThrow(/valid website/);

    const org = await organizationRow(t, organizationId);
    expect(org?.logoStorageId).toBeUndefined();
    // The picture is still waiting, so the person can fix the address and save again.
    expect(await pendingRows(t)).toHaveLength(1);
    expect(await inStorage(t, logo)).toBe(true);
  });

  it("keeps a saved logo safe from the clean-up of old uploads", async () => {
    const { asOwner, asAdmin, t, organizationId } = await setup();
    const logo = await upload(t, asOwner);
    await save(asOwner, organizationId, {
      logo: { action: "set", storageId: logo },
    });

    // Registering it again, by the owner or anyone else who learned its address,
    // is refused, so no pending row can ever lead to it being swept away.
    for (const who of [asOwner, asAdmin]) {
      const result = await who.mutation(
        api.documentUploads.registerDocumentUpload,
        { storageId: logo, fileName: "logo.png" },
      );
      expect(result.ok).toBe(false);
    }
    expect(await pendingRows(t)).toHaveLength(0);

    vi.setSystemTime(new Date(Date.now() + 3 * 24 * 60 * 60 * 1000));
    await t.mutation(internal.documentUploads.sweepStaleDocumentUploads, {});
    expect(await inStorage(t, logo)).toBe(true);
  });
});

describe("the record of changes", () => {
  it("notes who changed what, including the new website address", async () => {
    const { asAdmin, t, organizationId, ids } = await setup();
    const logo = await upload(t, asAdmin);
    await asAdmin.mutation(api.organizationProfile.updateOrganizationProfile, {
      organizationId,
      description: "New words.",
      website: "https://example.org",
      logo: { action: "set", storageId: logo },
    });

    const rows = await auditRows(t);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      action: "ORGANIZATION_PROFILE_UPDATED",
      actorId: ids.admin,
      organizationId,
    });
    expect(rows[0].note).toBe(
      "description updated, website set to https://example.org/, logo added",
    );
  });

  it("writes nothing when nothing changed", async () => {
    const { asOwner, t, organizationId } = await setup();
    const before = (await organizationRow(t, organizationId))?.updatedAt;
    vi.setSystemTime(new Date(Date.now() + 60_000));
    await asOwner.mutation(api.organizationProfile.updateOrganizationProfile, {
      organizationId,
      description: "A children's home in Nairobi.",
      website: "https://wemacentre.org",
    });
    expect(await auditRows(t)).toHaveLength(0);
    expect((await organizationRow(t, organizationId))?.updatedAt).toBe(before);
  });
});

describe("what the edit page starts from", () => {
  const read = (who: { query: Who["query"] }) =>
    who.query(api.organizationProfile.getOrganizationProfileForEdit, {
      slug: "wema-centre",
    });

  it("is nothing for someone who isn't signed in, isn't a member, or asks for an unknown page", async () => {
    const { t, asStranger, asOwner } = await setup();
    expect(await read(t)).toBeNull();
    expect(await read(asStranger)).toBeNull();
    expect(
      await asOwner.query(
        api.organizationProfile.getOrganizationProfileForEdit,
        {
          slug: "no-such-organization",
        },
      ),
    ).toBeNull();
  });

  it("tells a plain member they can't edit", async () => {
    const { asMember } = await setup();
    expect(await read(asMember)).toMatchObject({
      name: "Wema Centre",
      role: "MEMBER",
      canEdit: false,
    });
  });

  it("gives an owner and an admin the page as it is now, and says they can edit", async () => {
    const { asOwner, asAdmin, t, organizationId } = await setup();
    const logo = await upload(t, asOwner);
    await asOwner.mutation(api.organizationProfile.updateOrganizationProfile, {
      organizationId,
      logo: { action: "set", storageId: logo },
    });

    for (const [who, role] of [
      [asOwner, "OWNER"],
      [asAdmin, "ADMIN"],
    ] as const) {
      const page = await read(who);
      expect(page).toMatchObject({
        slug: "wema-centre",
        isVerified: true,
        description: "A children's home in Nairobi.",
        website: "https://wemacentre.org/",
        role,
        canEdit: true,
      });
      expect(page?.logoUrl).toBeTruthy();
      expect(page?.heroImageUrl).toBeNull();
    }
  });

  it("holds nothing private about the organization", async () => {
    const { asOwner } = await setup();
    const page = await read(asOwner);
    expect(Object.keys(page ?? {}).sort()).toEqual([
      "_id",
      "canEdit",
      "description",
      "heroImageUrl",
      "isVerified",
      "logoUrl",
      "name",
      "notice",
      "role",
      "slug",
      "website",
    ]);
  });
});
