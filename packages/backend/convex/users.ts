import { ConvexError, v } from "convex/values";
import { mutation, query, type MutationCtx } from "./_generated/server";
import { authComponent } from "./auth";
import { claimRegisteredImage, deleteStoredImage } from "./lib/profileImages";
import { getCurrentUserDoc } from "./lib/staff";
import { LEGAL_VERSION } from "@gouplift/shared/legal";
import { profileSchema } from "@gouplift/shared/validations/profile";

export const getCurrentUser = query({
  args: {},
  handler: async (ctx) => {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (!authUser) return null;

    const user = await ctx.db
      .query("users")
      .withIndex("by_authUserId", (q) => q.eq("authUserId", authUser._id))
      .unique();

    if (!user) return null;

    return {
      _id: user._id,
      authUserId: user.authUserId,
      role: user.role ?? "USER",
      name: user.displayName,
      image: user.image,
      // add any other fields you commonly need
    };
  },
});

export const getProfileStats = query({
  args: { userId: v.string() },
  handler: async (ctx, args) => {
    const followers = await ctx.db
      .query("follows")
      .withIndex("by_followingId", (q) => q.eq("followingId", args.userId))
      .collect();

    const following = await ctx.db
      .query("follows")
      .withIndex("by_followerId", (q) => q.eq("followerId", args.userId))
      .collect();

    return {
      followersCount: followers.length,
      followingCount: following.length,
    };
  },
});

export const isFollowing = query({
  args: {
    followerId: v.string(),
    followingId: v.string(),
  },

  handler: async (ctx, args) => {
    const follow = await ctx.db
      .query("follows")
      .withIndex("by_both", (q) =>
        q.eq("followerId", args.followerId).eq("followingId", args.followingId),
      )
      .first();

    return !!follow;
  },
});

export const toggleFollow = mutation({
  args: {
    followerId: v.string(),
    followingId: v.string(),
  },

  handler: async (ctx, args) => {
    // Prevent following yourself
    if (args.followerId === args.followingId) {
      throw new Error("You cannot follow yourself.");
    }

    const existing = await ctx.db
      .query("follows")
      .withIndex("by_both", (q) =>
        q.eq("followerId", args.followerId).eq("followingId", args.followingId),
      )
      .first();

    if (existing) {
      await ctx.db.delete(existing._id);
      return { following: false };
    }

    await ctx.db.insert("follows", {
      followerId: args.followerId,
      followingId: args.followingId,
    });

    return { following: true };
  },
});

export const updateProfile = mutation({
  args: {
    username: v.optional(v.string()),
    bio: v.optional(v.string()),
    location: v.optional(v.string()),
    website: v.optional(v.string()),
    isPrivate: v.optional(v.boolean()),
    courses: v.optional(v.array(v.string())),
  },
  handler: async (ctx, args) => {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (!authUser) {
      throw new ConvexError("You must be signed in to update your profile");
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_authUserId", (q) => q.eq("authUserId", authUser._id))
      .unique();
    if (!user) throw new ConvexError("Profile not found");

    const parsed = profileSchema.safeParse(args);
    if (!parsed.success) {
      throw new ConvexError(
        parsed.error.issues[0]?.message ?? "Invalid profile data",
      );
    }

    if (parsed.data.username && parsed.data.username !== user.username) {
      const existing = await ctx.db
        .query("users")
        .withIndex("by_username", (q) => q.eq("username", parsed.data.username))
        .first();
      if (existing && existing._id !== user._id) {
        throw new ConvexError("That username is already taken.");
      }
    }

    await ctx.db.patch(user._id, { ...parsed.data, updatedAt: Date.now() });
  },
});

export const getCurrentUserProfile = query({
  args: {},
  handler: async (ctx) => {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (!authUser) return null;

    const user = await ctx.db
      .query("users")
      .withIndex("by_authUserId", (q) => q.eq("authUserId", authUser._id))
      .unique();
    if (!user) return null;

    return {
      bio: user.bio ?? "",
      courses: user.courses ?? [],
      isPrivate: user.isPrivate ?? false,
      image: user.image,
      username: user.username ?? "",
      location: user.location ?? "",
      website: user.website ?? "",
      email: user.email,
      phoneNumber: user.phoneNumber ?? "",
      // On unless they have turned them off.
      commentEmails: user.commentEmails !== false,
      donationEmails: user.donationEmails !== false,
    };
  },
});

/** Saves one of the person's yes-or-no choices about email. */
async function saveEmailChoice(
  ctx: MutationCtx,
  field: "commentEmails" | "donationEmails",
  enabled: boolean,
): Promise<null> {
  const authUser = await authComponent.safeGetAuthUser(ctx);
  if (!authUser) {
    throw new ConvexError("You must be signed in to change this setting.");
  }

  const user = await ctx.db
    .query("users")
    .withIndex("by_authUserId", (q) => q.eq("authUserId", authUser._id))
    .unique();
  if (!user) throw new ConvexError("Profile not found");

  await ctx.db.patch(user._id, { [field]: enabled, updatedAt: Date.now() });
  return null;
}

/** Turns the emails about new comments on the person's fundraisers on or off. */
export const setCommentEmails = mutation({
  args: { enabled: v.boolean() },
  returns: v.null(),
  handler: (ctx, args) => saveEmailChoice(ctx, "commentEmails", args.enabled),
});

/** Turns the email for each new donation to the person's fundraisers on or off. */
export const setDonationEmails = mutation({
  args: { enabled: v.boolean() },
  returns: v.null(),
  handler: (ctx, args) => saveEmailChoice(ctx, "donationEmails", args.enabled),
});

/**
 * Records that the person ticked the box agreeing to the Terms of Use and
 * Privacy Policy when they signed up. The page calls this once they are signed
 * in. Accepting the version already on record again changes nothing, so the
 * first time stays the first time.
 */
export const acceptLegal = mutation({
  args: {},
  returns: v.null(),
  handler: async (ctx) => {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (!authUser) {
      throw new ConvexError("You must be signed in.");
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_authUserId", (q) => q.eq("authUserId", authUser._id))
      .unique();
    if (!user) throw new ConvexError("Profile not found");

    if (user.legalAcceptedVersion === LEGAL_VERSION) return null;

    const now = Date.now();
    await ctx.db.patch(user._id, {
      legalAcceptedAt: now,
      legalAcceptedVersion: LEGAL_VERSION,
      updatedAt: now,
    });
    return null;
  },
});

export const getUserById = query({
  args: {
    authUserId: v.string(),
  },
  handler: async (ctx, args) => {
    return await ctx.db
      .query("users")
      .withIndex("by_authUserId", (q) => q.eq("authUserId", args.authUserId))
      .unique();
  },
});

// A profile photo goes through the checked upload flow in documentUploads.ts:
// the browser asks for an upload URL there, uploads the file and registers it,
// then calls this with the file's id. Claiming it checks the file is theirs and
// is really a picture of an allowed type and size, so nobody can save another
// person's file (or anything that isn't a picture) as their photo.
export const setProfileImage = mutation({
  args: { storageId: v.id("_storage") },
  handler: async (ctx, { storageId }): Promise<string> => {
    const user = await getCurrentUserDoc(ctx);
    if (!user) {
      throw new ConvexError("You must be signed in to upload a photo");
    }

    if (storageId !== user.imageStorageId) {
      await claimRegisteredImage(ctx, user._id, storageId, "profile");
      // The photo it replaces is no longer used.
      await deleteStoredImage(ctx, user.imageStorageId);
    }

    const url = await ctx.storage.getUrl(storageId);
    if (!url) throw new ConvexError("Upload failed, please try again");

    await ctx.db.patch(user._id, {
      image: url,
      imageStorageId: storageId,
      updatedAt: Date.now(),
    });

    return url;
  },
});
