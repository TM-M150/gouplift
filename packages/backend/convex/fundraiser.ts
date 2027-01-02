import { v, ConvexError } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { authComponent } from "./auth";
import {
  legalAcceptance,
  requireLegalAcceptance,
  requireOthersConsent,
} from "./lib/legal";
import { requireConfirmedPhone } from "./lib/phoneConfirmed";
import { LEGAL_VERSION, needsOthersConsent } from "@gouplift/shared/legal";
import {
  fundraiserSchema,
  fundraiserUpdateSchema,
} from "@gouplift/shared/validations/fundraiser";
import { endDateProblem, hasEnded } from "@gouplift/shared/fundraiser-dates";
import { countyProblem } from "@gouplift/shared/constants/kenya-counties";
import {
  BROWSE_MAX,
  fundraiserSortValidator,
  sortFundraisers,
} from "@gouplift/shared/fundraiser-browse";
import {
  FEATURED_GRID_COUNT,
  pickSpotlight,
  weekNumber,
} from "@gouplift/shared/featured-fundraisers";
import { canViewFundraiser } from "./lib/fundraiserAccess";
import { claimRegisteredImage, deleteStoredImage } from "./lib/profileImages";
import { loadPublicOrganizationById } from "./lib/publicOrganizations";
import { isActiveAdmin } from "./lib/staff";

async function requireOwner(
  ctx: QueryCtx | MutationCtx,
  user: Doc<"users">,
  fundraiser: Doc<"fundraisers">,
) {
  if (fundraiser.creatorId !== user._id && !(await isActiveAdmin(ctx, user))) {
    throw new ConvexError(
      "You don't have permission to modify this fundraiser.",
    );
  }
}

export const createFundraiser = mutation({
  args: {
    title: v.string(),
    tagline: v.optional(v.string()),
    type: v.string(),
    story: v.string(),
    beneficiaryType: v.string(),
    beneficiaryName: v.optional(v.string()),
    beneficiaryRelationship: v.optional(v.string()),
    organizationName: v.optional(v.string()),
    organizationId: v.optional(v.id("organizations")),
    coverImage: v.optional(v.string()),
    coverImageStorageId: v.optional(v.id("_storage")),
    goalAmount: v.number(),
    currency: v.string(),
    isPrivate: v.optional(v.boolean()),
    startDate: v.optional(v.number()),
    endDate: v.optional(v.number()),
    country: v.optional(v.string()),
    location: v.optional(v.string()),
    commentsEnabled: v.optional(v.boolean()),
    // The organizer ticked the box agreeing to the Terms of Use and Privacy
    // Policy, which includes promising they may share the story and photos.
    // Ticked again for each fundraiser, so each one has its own record.
    acceptedLegal: v.optional(v.boolean()),
    // For a fundraiser for someone else: the organizer confirmed they have that
    // person's consent (or their guardian's) to share their details, photos and
    // story. Not needed for any other kind.
    confirmedOthersConsent: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (!authUser) {
      throw new ConvexError("You must be signed in to update your profile");
    }
    // Starting a fundraiser needs a phone number the person has confirmed.
    requireConfirmedPhone(authUser);
    requireLegalAcceptance(args.acceptedLegal);

    const user = await ctx.db
      .query("users")
      .withIndex("by_authUserId", (q) => q.eq("authUserId", authUser._id))
      .unique();

    if (!user) {
      throw new ConvexError("User profile not found");
    }

    // If this fundraiser is being created on behalf of an organization,
    // the creator needs to actually belong to it — any role (OWNER,
    // ADMIN, or MEMBER) is enough, since letting more than just the org's
    // creator run campaigns is the whole point of having a team.
    let organizationName: string | undefined = args.organizationName;

    if (args.organizationId) {
      const organizationId = args.organizationId;

      const membership = await ctx.db
        .query("organizationMembers")
        .withIndex("by_organizationId_and_userId", (q) =>
          q.eq("organizationId", organizationId).eq("userId", user._id),
        )
        .unique();

      if (!membership) {
        throw new ConvexError(
          "You don't have permission to create a fundraiser for this organization.",
        );
      }

      const organization = await ctx.db.get(organizationId);
      if (!organization) {
        throw new ConvexError("Organization not found.");
      }
      if (organization.verificationStatus === "REJECTED") {
        throw new ConvexError("This organization can't run fundraisers.");
      }
      if (organization.isSuspended === true) {
        throw new ConvexError(
          "This organization is suspended, so it can't start new fundraisers.",
        );
      }

      // Denormalized cache for display without a join — the real linked
      // org's actual name wins over whatever free-text name was passed.
      organizationName = organization.name;
    }

    const parsed = fundraiserSchema.safeParse({ ...args, organizationName });
    if (!parsed.success) {
      throw new ConvexError(
        parsed.error.issues[0]?.message ?? "Invalid profile data",
      );
    }

    // Checked on the parsed type, so a made-up one can't slip past the rule.
    requireOthersConsent(
      parsed.data.beneficiaryType,
      args.confirmedOthersConsent,
    );

    // Every fundraiser needs an end date, so none stays open forever.
    const now = Date.now();
    if (args.endDate === undefined) {
      throw new ConvexError("Choose when your fundraiser ends.");
    }
    const endProblem = endDateProblem(args.endDate, now);
    if (endProblem) throw new ConvexError(endProblem);

    // The cover photo must be a picture this person uploaded and registered
    // (see lib/profileImages.ts); anything else is turned away before the
    // fundraiser is created.
    if (args.coverImageStorageId) {
      await claimRegisteredImage(
        ctx,
        user._id,
        args.coverImageStorageId,
        "cover",
      );
    }

    const newFundraiser = await ctx.db.insert("fundraisers", {
      creatorId: user._id,
      title: parsed.data.title,
      tagline: parsed.data.tagline,
      story: parsed.data.story,
      type: parsed.data.type,
      beneficiaryType: parsed.data.beneficiaryType,
      beneficiaryName: parsed.data.beneficiaryName,
      beneficiaryRelationship: parsed.data.beneficiaryRelationship,
      organizationName,
      organizationId: args.organizationId,
      tags: parsed.data.tags,
      coverImage: parsed.data.coverImage,
      coverImageStorageId: args.coverImageStorageId,
      goalAmount: parsed.data.goalAmount,
      currency: "KES",
      country: parsed.data.country,
      location: parsed.data.location,
      amountRaised: 0,
      donorCount: 0,
      status: "ACTIVE",
      isPrivate: args.isPrivate ?? false,
      isVerified: false,
      commentsEnabled: args.commentsEnabled ?? true,
      startDate: args.startDate,
      endDate: args.endDate,
      ...legalAcceptance(now),
      // Ours, never the caller's, like the agreement time.
      ...(needsOthersConsent(parsed.data.beneficiaryType)
        ? { othersConsentAt: now }
        : {}),
      createdAt: now,
      updatedAt: now,
    });

    // Also on the person, so the account shows they agreed, even if they came
    // in by a path that skipped the sign-up box (an older account, or Google
    // from the sign-in page).
    await ctx.db.patch(user._id, {
      legalAcceptedAt: now,
      legalAcceptedVersion: LEGAL_VERSION,
      updatedAt: now,
    });

    return newFundraiser;
  },
});

export const listMyFundraisers = query({
  args: {},
  handler: async (ctx) => {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (!authUser) {
      return [];
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_authUserId", (q) => q.eq("authUserId", authUser._id))
      .unique();

    if (!user) {
      return [];
    }

    const fundraisers = await ctx.db
      .query("fundraisers")
      .withIndex("by_creatorId", (q) => q.eq("creatorId", user._id))
      .order("desc")
      .collect();

    return Promise.all(
      fundraisers.map(async (fundraiser) => ({
        _id: fundraiser._id,
        title: fundraiser.title,
        type: fundraiser.type,
        status: fundraiser.status,
        // Taken off the site while staff look into a report.
        suspended: fundraiser.isFlagged === true,
        goalAmount: fundraiser.goalAmount,
        amountRaised: fundraiser.amountRaised,
        currency: fundraiser.currency,
        donorCount: fundraiser.donorCount,
        location: fundraiser.location,
        createdAt: fundraiser.createdAt,
        coverImageUrl: fundraiser.coverImageStorageId
          ? await ctx.storage.getUrl(fundraiser.coverImageStorageId)
          : (fundraiser.coverImage ?? null),
      })),
    );
  },
});

export const getFundraiserById = query({
  args: { fundraiserId: v.id("fundraisers") },
  handler: async (ctx, args) => {
    const fundraiser = await ctx.db.get(args.fundraiserId);
    if (!fundraiser) {
      return null;
    }

    // Restricted fundraisers are only visible to their owner or staff —
    // everyone else gets treated as "not found" rather than "forbidden"
    // so the detail page doesn't leak that a restricted fundraiser exists.
    if (!(await canViewFundraiser(ctx, fundraiser))) {
      return null;
    }

    return {
      ...fundraiser,
      coverImageUrl: fundraiser.coverImageStorageId
        ? await ctx.storage.getUrl(fundraiser.coverImageStorageId)
        : (fundraiser.coverImage ?? null),
    };
  },
});

// The organization a fundraiser is run for, for the card on its page that links
// to the organization's own page. A separate query, not a field of
// getFundraiserById: that one is the fundraiser as the edit form reads it.
// It answers only to someone who may see the fundraiser, so a restricted one
// doesn't give away its organization either; null when there is no organization
// or it isn't shown.
export const getFundraiserOrganization = query({
  args: { fundraiserId: v.id("fundraisers") },
  handler: async (ctx, args) => {
    const fundraiser = await ctx.db.get(args.fundraiserId);
    if (!fundraiser || !(await canViewFundraiser(ctx, fundraiser))) {
      return null;
    }
    return await loadPublicOrganizationById(ctx, fundraiser.organizationId);
  },
});

const FUNDRAISER_TYPE_ORDER = [
  "MEDICAL",
  "EDUCATION",
  "EMERGENCY",
  "MEMORIAL_FUNERAL",
  "COMMUNITY_HARAMBEE",
  "BUSINESS_STARTUP",
  "SPORTS",
  "CREATIVE_ARTS",
  "ANIMAL_WELFARE",
  "ENVIRONMENT",
  "DISASTER_RELIEF",
  "NONPROFIT",
  "OTHER",
] as const;

const SCAN_LIMIT = 200;

const PER_GROUP_LIMIT = 6;

export const listFundraisersByType = query({
  args: {},
  handler: async (ctx) => {
    const fundraisers = await ctx.db
      .query("fundraisers")
      .withIndex("by_status", (q) => q.eq("status", "ACTIVE"))
      .filter((q) =>
        q.and(
          q.eq(q.field("isPrivate"), false),
          q.neq(q.field("isFlagged"), true),
        ),
      )
      .order("desc")
      .take(SCAN_LIMIT);

    const groups = FUNDRAISER_TYPE_ORDER.map((type) => ({
      type,
      fundraisers: fundraisers
        .filter((f) => f.type === type)
        .slice(0, PER_GROUP_LIMIT),
    })).filter((group) => group.fundraisers.length > 0);

    return Promise.all(
      groups.map(async (group) => ({
        type: group.type,
        fundraisers: await Promise.all(
          group.fundraisers.map(async (fundraiser) => ({
            _id: fundraiser._id,
            title: fundraiser.title,
            goalAmount: fundraiser.goalAmount,
            amountRaised: fundraiser.amountRaised,
            currency: fundraiser.currency,
            donorCount: fundraiser.donorCount,
            location: fundraiser.location,
            coverImageUrl: fundraiser.coverImageStorageId
              ? await ctx.storage.getUrl(fundraiser.coverImageStorageId)
              : (fundraiser.coverImage ?? null),
          })),
        ),
      })),
    );
  },
});

const FEATURED_CANDIDATES = 60;

/**
 * Fundraisers for the homepage, in two lists. There is no staff "pin" yet.
 *
 * - `spotlight`: up to five for the slideshow in the hero. They are public,
 *   active ones with a photo, and which five changes every Monday (Nairobi
 *   time) so each gets a turn: see pickSpotlight. When none has a photo, the
 *   pool is every open one instead, so a new platform still has a spotlight.
 * - `more`: up to six others for the grid below, not the ones in the
 *   slideshow: with a photo first, then by how many donations they have, then
 *   newest.
 *
 * Queries must not read the clock, so the caller passes `now` (rounded, so
 * the result stays cacheable) to drop fundraisers that have ended or not
 * started yet, and to say which week it is.
 */
export const listFeaturedFundraisers = query({
  args: { now: v.number() },
  handler: async (ctx, args) => {
    const candidates = await ctx.db
      .query("fundraisers")
      .withIndex("by_status", (q) => q.eq("status", "ACTIVE"))
      .filter((q) => q.eq(q.field("isPrivate"), false))
      .order("desc")
      .take(FEATURED_CANDIDATES);

    const hasCover = (f: Doc<"fundraisers">) =>
      Boolean(f.coverImageStorageId || f.coverImage);

    const open = candidates.filter(
      (f) =>
        f.isFlagged !== true &&
        (f.startDate === undefined || f.startDate <= args.now) &&
        (f.endDate === undefined || f.endDate > args.now),
    );

    const withPhoto = open.filter(hasCover);
    const spotlight = pickSpotlight(
      withPhoto.length > 0 ? withPhoto : open,
      weekNumber(args.now),
    );
    const inSpotlight = new Set(spotlight.map((f) => f._id));

    const more = open
      .filter((f) => !inSpotlight.has(f._id))
      .sort(
        (a, b) =>
          Number(hasCover(b)) - Number(hasCover(a)) ||
          b.donorCount - a.donorCount ||
          b._creationTime - a._creationTime,
      )
      .slice(0, FEATURED_GRID_COUNT);

    const card = async (fundraiser: Doc<"fundraisers">) => ({
      _id: fundraiser._id,
      title: fundraiser.title,
      goalAmount: fundraiser.goalAmount,
      amountRaised: fundraiser.amountRaised,
      currency: fundraiser.currency,
      donorCount: fundraiser.donorCount,
      location: fundraiser.location,
      coverImageUrl: fundraiser.coverImageStorageId
        ? await ctx.storage.getUrl(fundraiser.coverImageStorageId)
        : (fundraiser.coverImage ?? null),
    });

    return {
      spotlight: await Promise.all(spotlight.map(card)),
      more: await Promise.all(more.map(card)),
    };
  },
});

/**
 * The browse page's list when a category or a sort is picked: one flat list,
 * not the six-per-category groups. The page shows it a dozen at a time, so
 * this sends up to BROWSE_MAX and says whether there were more. Like the
 * groups it looks at the 200 newest active public fundraisers, so a sort ranks
 * those, not every fundraiser ever.
 *
 * Queries must not read the clock, so the caller passes `now` (rounded, so
 * the result stays cacheable) to leave out ones that have ended or haven't
 * started.
 */
export const browseFundraisers = query({
  args: {
    // Unknown text matches nothing, the same as a category with no fundraisers.
    type: v.optional(v.string()),
    sort: fundraiserSortValidator,
    now: v.number(),
  },
  handler: async (ctx, args) => {
    const active = await ctx.db
      .query("fundraisers")
      .withIndex("by_status", (q) => q.eq("status", "ACTIVE"))
      .filter((q) =>
        q.and(
          q.eq(q.field("isPrivate"), false),
          q.neq(q.field("isFlagged"), true),
        ),
      )
      .order("desc")
      .take(SCAN_LIMIT);

    const open = active.filter(
      (f) =>
        (args.type === undefined || f.type === args.type) &&
        (f.startDate === undefined || f.startDate <= args.now) &&
        (f.endDate === undefined || f.endDate > args.now),
    );
    const sorted = sortFundraisers(open, args.sort);

    return {
      hasMore: sorted.length > BROWSE_MAX,
      fundraisers: await Promise.all(
        sorted.slice(0, BROWSE_MAX).map(async (fundraiser) => ({
          _id: fundraiser._id,
          title: fundraiser.title,
          goalAmount: fundraiser.goalAmount,
          amountRaised: fundraiser.amountRaised,
          currency: fundraiser.currency,
          donorCount: fundraiser.donorCount,
          location: fundraiser.location,
          endDate: fundraiser.endDate,
          coverImageUrl: fundraiser.coverImageStorageId
            ? await ctx.storage.getUrl(fundraiser.coverImageStorageId)
            : (fundraiser.coverImage ?? null),
        })),
      ),
    };
  },
});

export const searchFundraisers = query({
  args: { searchTerm: v.string() },
  handler: async (ctx, args) => {
    const trimmed = args.searchTerm.trim();
    if (!trimmed) {
      return [];
    }

    const found = await ctx.db
      .query("fundraisers")
      .withSearchIndex("search_title", (q) =>
        q
          .search("title", trimmed)
          .eq("status", "ACTIVE")
          .eq("isPrivate", false),
      )
      .take(20);
    // A suspended fundraiser is taken off the site while staff look into it,
    // and the search index has no field for that, so it is dropped here.
    const fundraisers = found.filter((f) => f.isFlagged !== true);

    return Promise.all(
      fundraisers.map(async (fundraiser) => ({
        _id: fundraiser._id,
        title: fundraiser.title,
        goalAmount: fundraiser.goalAmount,
        amountRaised: fundraiser.amountRaised,
        donorCount: fundraiser.donorCount,
        location: fundraiser.location,
        coverImageUrl: fundraiser.coverImageStorageId
          ? await ctx.storage.getUrl(fundraiser.coverImageStorageId)
          : (fundraiser.coverImage ?? null),
      })),
    );
  },
});

const LOCKED_STATUSES = new Set([
  "COMPLETED",
  "CANCELLED",
  "REJECTED",
  "EXPIRED",
]);

export const updateFundraiser = mutation({
  args: {
    fundraiserId: v.id("fundraisers"),
    title: v.string(),
    tagline: v.optional(v.string()),
    story: v.string(),
    type: v.string(),
    location: v.optional(v.string()),
    goalAmount: v.number(),
    coverImageStorageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (!authUser) {
      throw new ConvexError("You must be signed in to edit a fundraiser");
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_authUserId", (q) => q.eq("authUserId", authUser._id))
      .unique();
    if (!user) {
      throw new ConvexError("User profile not found");
    }

    const fundraiser = await ctx.db.get(args.fundraiserId);
    if (!fundraiser) {
      throw new ConvexError("Fundraiser not found");
    }

    await requireOwner(ctx, user, fundraiser);

    if (LOCKED_STATUSES.has(fundraiser.status)) {
      throw new ConvexError(
        `This fundraiser is ${fundraiser.status.toLowerCase()} and can no longer be edited.`,
      );
    }

    const parsed = fundraiserUpdateSchema.safeParse(args);
    if (!parsed.success) {
      throw new ConvexError(
        parsed.error.issues[0]?.message ?? "Invalid fundraiser data",
      );
    }

    // A county from the list, or the place the fundraiser already has.
    const placeProblem = countyProblem(
      parsed.data.location,
      fundraiser.location,
    );
    if (placeProblem) throw new ConvexError(placeProblem);

    // Swap the cover image only if a new one was actually uploaded. It must be
    // a picture this person uploaded and registered; the old file is deleted so
    // it doesn't linger orphaned.
    const newCover =
      args.coverImageStorageId &&
      args.coverImageStorageId !== fundraiser.coverImageStorageId
        ? args.coverImageStorageId
        : undefined;
    if (newCover) {
      await claimRegisteredImage(ctx, user._id, newCover, "cover");
      await deleteStoredImage(ctx, fundraiser.coverImageStorageId);
    }

    await ctx.db.patch(args.fundraiserId, {
      title: parsed.data.title,
      tagline: parsed.data.tagline,
      story: parsed.data.story,
      type: parsed.data.type,
      location: parsed.data.location,
      goalAmount: parsed.data.goalAmount,
      ...(newCover ? { coverImageStorageId: newCover } : {}),
      updatedAt: Date.now(),
    });

    return args.fundraiserId;
  },
});

/**
 * Moves a running fundraiser's end date later. It can't shorten a date or
 * bring back one that has already ended: an ended fundraiser stays ended, and
 * the owner starts a new one if they need more time. A fundraiser with no end
 * date (made before end dates were required) can be given one.
 */
export const extendEndDate = mutation({
  args: { fundraiserId: v.id("fundraisers"), endDate: v.number() },
  returns: v.null(),
  handler: async (ctx, args) => {
    const authUser = await authComponent.safeGetAuthUser(ctx);
    if (!authUser) {
      throw new ConvexError("You must be signed in to edit a fundraiser");
    }

    const user = await ctx.db
      .query("users")
      .withIndex("by_authUserId", (q) => q.eq("authUserId", authUser._id))
      .unique();
    if (!user) {
      throw new ConvexError("User profile not found");
    }

    const fundraiser = await ctx.db.get(args.fundraiserId);
    if (!fundraiser) {
      throw new ConvexError("Fundraiser not found");
    }
    await requireOwner(ctx, user, fundraiser);

    const now = Date.now();
    if (fundraiser.status !== "ACTIVE" || hasEnded(fundraiser.endDate, now)) {
      throw new ConvexError(
        "Only a running fundraiser can be extended. This one has ended or isn't open.",
      );
    }

    const problem = endDateProblem(args.endDate, now);
    if (problem) throw new ConvexError(problem);

    if (
      fundraiser.endDate !== undefined &&
      args.endDate <= fundraiser.endDate
    ) {
      throw new ConvexError("Choose a date after the current end date.");
    }

    await ctx.db.patch(fundraiser._id, {
      endDate: args.endDate,
      updatedAt: now,
    });
    return null;
  },
});
