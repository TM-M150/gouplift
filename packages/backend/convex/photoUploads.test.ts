/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import schema from "./schema";
import { api, internal } from "./_generated/api";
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

// Profile photos and cover photos are saved only if they are pictures the
// person uploaded and registered themselves, of an allowed type and size.

const modules = import.meta.glob("./**/*.ts");
type T = TestConvex<typeof schema>;

const MB = 1024 * 1024;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const JPEG = "image/jpeg";
const PDF = "application/pdf";
const STORY =
  "A story that is long enough to be a story, with plenty of detail.";

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-15T06:00:00Z"));
});
afterEach(() => {
  vi.useRealTimers();
});

async function setup() {
  const t = convexTest(schema, modules);
  const users = await t.run(async (ctx) => {
    const now = Date.now();
    const make = (authUserId: string) =>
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
    return { alice: await make("auth_alice"), bob: await make("auth_bob") };
  });
  return {
    t,
    users,
    asAlice: t.withIdentity({ subject: "auth_alice" }),
    asBob: t.withIdentity({ subject: "auth_bob" }),
  };
}

type Who = ReturnType<T["withIdentity"]>;

/** Puts a file straight into storage, the way an upload would. */
function store(t: T, opts: { type?: string; bytes?: number } = {}) {
  const { type = JPEG, bytes = 100 * 1024 } = opts;
  return t.run((ctx) =>
    ctx.storage.store(new Blob([new Uint8Array(bytes)], { type })),
  );
}

/** A file uploaded and registered by `who`, the way the browser does it. */
async function uploaded(
  t: T,
  who: Who,
  opts: { type?: string; bytes?: number } = {},
): Promise<Id<"_storage">> {
  const storageId = await store(t, opts);
  const result = await who.mutation(
    api.documentUploads.registerDocumentUpload,
    { storageId, fileName: "photo.jpg" },
  );
  expect(result).toEqual({ ok: true });
  return storageId;
}

function inStorage(t: T, id: Id<"_storage">) {
  return t.run(
    async (ctx) => (await ctx.db.system.get("_storage", id)) !== null,
  );
}

function pendingRows(t: T) {
  return t.run((ctx) => ctx.db.query("pendingUploads").collect());
}

const newFundraiser = (overrides: Record<string, unknown> = {}) => ({
  title: "Water for Kajiado",
  type: "COMMUNITY_HARAMBEE",
  story: STORY,
  beneficiaryType: "SELF",
  goalAmount: 100000,
  currency: "KES",
  endDate: Date.now() + 30 * DAY,
  acceptedLegal: true,
  ...overrides,
});

const editWith = (
  fundraiserId: Id<"fundraisers">,
  coverImageStorageId?: Id<"_storage">,
) => ({
  fundraiserId,
  title: "Water for Kajiado",
  type: "COMMUNITY_HARAMBEE",
  story: STORY,
  goalAmount: 100000,
  coverImageStorageId,
});

describe("saving a profile photo", () => {
  it("is for signed-in users only", async () => {
    const { t } = await setup();
    const storageId = await store(t);
    await expect(
      t.mutation(api.users.setProfileImage, { storageId }),
    ).rejects.toThrow(/signed in/);
  });

  it("saves a picture the person uploaded and registered", async () => {
    const { t, users, asAlice } = await setup();
    const storageId = await uploaded(t, asAlice);

    const url = await asAlice.mutation(api.users.setProfileImage, {
      storageId,
    });

    const alice = await t.run((ctx) => ctx.db.get(users.alice));
    expect(alice?.imageStorageId).toBe(storageId);
    expect(alice?.image).toBe(url);
    expect(typeof url).toBe("string");
    // Claimed, so the clean-up of unused uploads leaves it alone.
    expect(await pendingRows(t)).toHaveLength(0);
  });

  it("deletes the photo it replaces", async () => {
    const { t, users, asAlice } = await setup();
    const first = await uploaded(t, asAlice);
    await asAlice.mutation(api.users.setProfileImage, { storageId: first });
    const second = await uploaded(t, asAlice);

    await asAlice.mutation(api.users.setProfileImage, { storageId: second });

    expect(await inStorage(t, first)).toBe(false);
    expect(await inStorage(t, second)).toBe(true);
    expect(
      (await t.run((ctx) => ctx.db.get(users.alice)))?.imageStorageId,
    ).toBe(second);
  });

  it("keeps the photo when it is saved again", async () => {
    const { t, asAlice } = await setup();
    const storageId = await uploaded(t, asAlice);
    await asAlice.mutation(api.users.setProfileImage, { storageId });

    await asAlice.mutation(api.users.setProfileImage, { storageId });

    expect(await inStorage(t, storageId)).toBe(true);
  });

  it("turns away a file that was never registered", async () => {
    const { t, users, asAlice } = await setup();
    const storageId = await store(t);

    await expect(
      asAlice.mutation(api.users.setProfileImage, { storageId }),
    ).rejects.toThrow(/wasn't uploaded properly/);

    expect(
      (await t.run((ctx) => ctx.db.get(users.alice)))?.imageStorageId,
    ).toBeUndefined();
  });

  it("turns away a file someone else uploaded", async () => {
    const { t, asAlice, asBob } = await setup();
    const storageId = await uploaded(t, asBob);

    await expect(
      asAlice.mutation(api.users.setProfileImage, { storageId }),
    ).rejects.toThrow(/wasn't uploaded properly/);

    // It is still Bob's, waiting for him to use it.
    expect(await pendingRows(t)).toHaveLength(1);
    expect(await inStorage(t, storageId)).toBe(true);
  });

  it("won't let someone take another person's photo as their own", async () => {
    const { t, users, asAlice, asBob } = await setup();
    const alicesPhoto = await uploaded(t, asAlice);
    await asAlice.mutation(api.users.setProfileImage, {
      storageId: alicesPhoto,
    });

    // The address of a photo is public, so anyone can learn its id.
    await expect(
      asBob.mutation(api.users.setProfileImage, { storageId: alicesPhoto }),
    ).rejects.toThrow(/wasn't uploaded properly/);

    expect(await inStorage(t, alicesPhoto)).toBe(true);
    expect(
      (await t.run((ctx) => ctx.db.get(users.alice)))?.imageStorageId,
    ).toBe(alicesPhoto);
    expect(
      (await t.run((ctx) => ctx.db.get(users.bob)))?.imageStorageId,
    ).toBeUndefined();
  });

  it("turns away a picture that is too large", async () => {
    const { t, asAlice } = await setup();
    // A document may be up to 10 MB, so registering accepts it. A profile
    // photo may not.
    const storageId = await uploaded(t, asAlice, { bytes: 6 * MB });

    await expect(
      asAlice.mutation(api.users.setProfileImage, { storageId }),
    ).rejects.toThrow(/profile photo is larger than 5 MB/);
  });

  it("turns away a file that is not a picture", async () => {
    const { t, asAlice } = await setup();
    const storageId = await uploaded(t, asAlice, { type: PDF });

    await expect(
      asAlice.mutation(api.users.setProfileImage, { storageId }),
    ).rejects.toThrow(/JPG, PNG or WebP/);
  });

  it("leaves the current photo alone when the new one is turned away", async () => {
    const { t, users, asAlice } = await setup();
    const current = await uploaded(t, asAlice);
    await asAlice.mutation(api.users.setProfileImage, { storageId: current });
    const notAPicture = await uploaded(t, asAlice, { type: PDF });

    await expect(
      asAlice.mutation(api.users.setProfileImage, { storageId: notAPicture }),
    ).rejects.toThrow();

    expect(await inStorage(t, current)).toBe(true);
    expect(
      (await t.run((ctx) => ctx.db.get(users.alice)))?.imageStorageId,
    ).toBe(current);
  });
});

describe("the cover photo of a new fundraiser", () => {
  it("is saved when it is a picture the person uploaded and registered", async () => {
    const { t, asAlice } = await setup();
    const storageId = await uploaded(t, asAlice);

    const id = await asAlice.mutation(
      api.fundraiser.createFundraiser,
      newFundraiser({ coverImageStorageId: storageId }),
    );

    expect((await t.run((ctx) => ctx.db.get(id)))?.coverImageStorageId).toBe(
      storageId,
    );
    expect(await pendingRows(t)).toHaveLength(0);
  });

  it("may be left out", async () => {
    const { t, asAlice } = await setup();
    const id = await asAlice.mutation(
      api.fundraiser.createFundraiser,
      newFundraiser(),
    );
    expect(
      (await t.run((ctx) => ctx.db.get(id)))?.coverImageStorageId,
    ).toBeUndefined();
  });

  it.each([
    ["was never registered", "unregistered"],
    ["belongs to someone else", "bobs"],
    ["is too large", "large"],
    ["is not a picture", "pdf"],
  ] as const)(
    "turns away a photo that %s, and creates nothing",
    async (_label, which) => {
      const { t, asAlice, asBob } = await setup();
      const storageId =
        which === "unregistered"
          ? await store(t)
          : which === "bobs"
            ? await uploaded(t, asBob)
            : which === "large"
              ? await uploaded(t, asAlice, { bytes: 6 * MB })
              : await uploaded(t, asAlice, { type: PDF });

      await expect(
        asAlice.mutation(
          api.fundraiser.createFundraiser,
          newFundraiser({ coverImageStorageId: storageId }),
        ),
      ).rejects.toThrow();

      expect(
        await t.run((ctx) => ctx.db.query("fundraisers").collect()),
      ).toHaveLength(0);
    },
  );

  it("can't be a photo that is already on another fundraiser", async () => {
    const { t, asAlice, asBob } = await setup();
    const storageId = await uploaded(t, asAlice);
    await asAlice.mutation(
      api.fundraiser.createFundraiser,
      newFundraiser({ coverImageStorageId: storageId }),
    );

    // Its address is public, so Bob can learn the id.
    await expect(
      asBob.mutation(
        api.fundraiser.createFundraiser,
        newFundraiser({ coverImageStorageId: storageId }),
      ),
    ).rejects.toThrow(/wasn't uploaded properly/);
    expect(await inStorage(t, storageId)).toBe(true);
  });
});

describe("the cover photo when editing a fundraiser", () => {
  async function withCover() {
    const ctx = await setup();
    const first = await uploaded(ctx.t, ctx.asAlice);
    const id = await ctx.asAlice.mutation(
      api.fundraiser.createFundraiser,
      newFundraiser({ coverImageStorageId: first }),
    );
    return { ...ctx, id, first };
  }

  it("replaces the old photo and deletes its file", async () => {
    const { t, asAlice, id, first } = await withCover();
    const second = await uploaded(t, asAlice);

    await asAlice.mutation(
      api.fundraiser.updateFundraiser,
      editWith(id, second),
    );

    expect((await t.run((ctx) => ctx.db.get(id)))?.coverImageStorageId).toBe(
      second,
    );
    expect(await inStorage(t, first)).toBe(false);
    expect(await inStorage(t, second)).toBe(true);
  });

  it("keeps the photo when it is sent again unchanged", async () => {
    const { t, asAlice, id, first } = await withCover();

    await asAlice.mutation(
      api.fundraiser.updateFundraiser,
      editWith(id, first),
    );

    expect(await inStorage(t, first)).toBe(true);
    expect((await t.run((ctx) => ctx.db.get(id)))?.coverImageStorageId).toBe(
      first,
    );
  });

  it("keeps the photo when none is sent", async () => {
    const { t, asAlice, id, first } = await withCover();

    await asAlice.mutation(api.fundraiser.updateFundraiser, editWith(id));

    expect(await inStorage(t, first)).toBe(true);
  });

  it.each([
    ["was never registered", "unregistered"],
    ["belongs to someone else", "bobs"],
    ["is too large", "large"],
    ["is not a picture", "pdf"],
  ] as const)(
    "turns away a photo that %s, and keeps the current one",
    async (_label, which) => {
      const { t, asAlice, asBob, id, first } = await withCover();
      const storageId =
        which === "unregistered"
          ? await store(t)
          : which === "bobs"
            ? await uploaded(t, asBob)
            : which === "large"
              ? await uploaded(t, asAlice, { bytes: 6 * MB })
              : await uploaded(t, asAlice, { type: PDF });

      await expect(
        asAlice.mutation(
          api.fundraiser.updateFundraiser,
          editWith(id, storageId),
        ),
      ).rejects.toThrow();

      expect(await inStorage(t, first)).toBe(true);
      expect((await t.run((ctx) => ctx.db.get(id)))?.coverImageStorageId).toBe(
        first,
      );
    },
  );

  it("can't be the photo of another fundraiser", async () => {
    const { t, asAlice, id, first } = await withCover();
    const other = await asAlice.mutation(
      api.fundraiser.createFundraiser,
      newFundraiser({ title: "Books for Kitui" }),
    );

    await expect(
      asAlice.mutation(api.fundraiser.updateFundraiser, editWith(other, first)),
    ).rejects.toThrow(/wasn't uploaded properly/);

    expect(await inStorage(t, first)).toBe(true);
    expect((await t.run((ctx) => ctx.db.get(id)))?.coverImageStorageId).toBe(
      first,
    );
  });
});

describe("photos that are already in use", () => {
  it("can't be registered as someone else's upload", async () => {
    const { t, asAlice, asBob } = await setup();
    const profile = await uploaded(t, asAlice);
    await asAlice.mutation(api.users.setProfileImage, { storageId: profile });
    const cover = await uploaded(t, asAlice);
    await asAlice.mutation(
      api.fundraiser.createFundraiser,
      newFundraiser({ coverImageStorageId: cover }),
    );

    // Both were uploaded moments ago, which is the window registering allows,
    // and both addresses are public. Registered by Bob they would have been
    // swept up and deleted a day later.
    for (const storageId of [profile, cover]) {
      expect(
        await asBob.mutation(api.documentUploads.registerDocumentUpload, {
          storageId,
          fileName: "photo.jpg",
        }),
      ).toEqual({
        ok: false,
        error: "That file wasn't uploaded properly. Please try again.",
      });
    }
    expect(await pendingRows(t)).toHaveLength(0);

    vi.setSystemTime(Date.now() + 2 * DAY);
    await t.mutation(internal.documentUploads.sweepStaleDocumentUploads, {});
    expect(await inStorage(t, profile)).toBe(true);
    expect(await inStorage(t, cover)).toBe(true);
  });

  it("are not deleted by the clean-up of unused uploads", async () => {
    const { t, asAlice } = await setup();
    // Registered but never used, so the clean-up removes it...
    const stray = await uploaded(t, asAlice);
    // ...unlike a photo that was saved.
    const kept = await uploaded(t, asAlice);
    await asAlice.mutation(api.users.setProfileImage, { storageId: kept });

    vi.setSystemTime(Date.now() + 2 * DAY);
    await t.mutation(internal.documentUploads.sweepStaleDocumentUploads, {});

    expect(await inStorage(t, stray)).toBe(false);
    expect(await inStorage(t, kept)).toBe(true);
  });
});
