import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";
import { logAction } from "./lib/adminAudit";
import { isOrganizationManager, requireManagerAccess } from "./lib/orgAccess";
import { toPublicOrganization } from "./lib/publicOrganizations";
import { claimRegisteredImage, deleteStoredImage } from "./lib/profileImages";
import { getCurrentUserDoc } from "./lib/staff";
import { organizationProfileSchema } from "@gouplift/shared/validations/organization-profile";

// What an organization shows the public about itself: a logo, a banner, a
// description and a website. Its owner and its admins may change these; the
// name, type and registration details are what was verified, so they can't be
// changed here.
//
// A change goes live straight away, so each one is written to the audit log
// (who, and what changed, including the new website address): a reviewer can
// see what an organization did to its page after it was verified.

type OrganizationPatch = Partial<
  Omit<Doc<"organizations">, "_id" | "_creationTime">
>;

// What to do with a picture: use a file the person uploaded, or take it away.
// Leaving it out of the call leaves the picture as it is.
const imageChangeValidator = v.union(
  v.object({ action: v.literal("set"), storageId: v.id("_storage") }),
  v.object({ action: v.literal("remove") }),
);

export const updateOrganizationProfile = mutation({
  args: {
    organizationId: v.id("organizations"),
    // Left out: unchanged. Blank: removed.
    description: v.optional(v.string()),
    website: v.optional(v.string()),
    logo: v.optional(imageChangeValidator),
    banner: v.optional(imageChangeValidator),
  },
  handler: async (ctx, args): Promise<null> => {
    const { user, organization } = await requireManagerAccess(
      ctx,
      args.organizationId,
    );

    const patch: OrganizationPatch = {};
    const changes: string[] = [];
    // Something staff may want to look at: a website, logo or banner that is
    // now different. Taking one away, or editing the description, is not.
    let needsLook = false;

    // Only what was sent is checked, so a website saved long ago that wouldn't
    // pass today never blocks an unrelated change.
    if (args.description !== undefined) {
      const parsed = organizationProfileSchema.shape.description.safeParse(
        args.description,
      );
      if (!parsed.success) {
        throw new ConvexError(
          parsed.error.issues[0]?.message ?? "Check the description.",
        );
      }
      if (parsed.data !== organization.description) {
        patch.description = parsed.data;
        changes.push(
          parsed.data ? "description updated" : "description removed",
        );
      }
    }

    if (args.website !== undefined) {
      const parsed = organizationProfileSchema.shape.website.safeParse(
        args.website,
      );
      if (!parsed.success) {
        throw new ConvexError(
          parsed.error.issues[0]?.message ?? "Check the website address.",
        );
      }
      if (parsed.data !== organization.website) {
        patch.website = parsed.data;
        changes.push(
          parsed.data ? `website set to ${parsed.data}` : "website removed",
        );
        if (parsed.data) needsLook = true;
      }
    }

    if (args.logo) {
      const had = Boolean(organization.logoStorageId || organization.logoUrl);
      if (args.logo.action === "set") {
        if (args.logo.storageId !== organization.logoStorageId) {
          await claimRegisteredImage(
            ctx,
            user._id,
            args.logo.storageId,
            "logo",
          );
          await deleteStoredImage(ctx, organization.logoStorageId);
          patch.logoStorageId = args.logo.storageId;
          // A link set by hand before this page existed gives way to the upload.
          patch.logoUrl = undefined;
          changes.push(had ? "logo replaced" : "logo added");
          needsLook = true;
        }
      } else if (had) {
        await deleteStoredImage(ctx, organization.logoStorageId);
        patch.logoStorageId = undefined;
        patch.logoUrl = undefined;
        changes.push("logo removed");
      }
    }

    if (args.banner) {
      const had = Boolean(
        organization.heroImageStorageId || organization.heroImageUrl,
      );
      if (args.banner.action === "set") {
        if (args.banner.storageId !== organization.heroImageStorageId) {
          await claimRegisteredImage(
            ctx,
            user._id,
            args.banner.storageId,
            "banner",
          );
          await deleteStoredImage(ctx, organization.heroImageStorageId);
          patch.heroImageStorageId = args.banner.storageId;
          patch.heroImageUrl = undefined;
          changes.push(had ? "banner replaced" : "banner added");
          needsLook = true;
        }
      } else if (had) {
        await deleteStoredImage(ctx, organization.heroImageStorageId);
        patch.heroImageStorageId = undefined;
        patch.heroImageUrl = undefined;
        changes.push("banner removed");
      }
    }

    if (changes.length === 0) return null;

    const now = Date.now();
    // A verified page that changed is counted for staff until they look. The
    // earliest unchecked change is kept, so more edits don't push it back.
    if (needsLook && organization.verificationStatus === "VERIFIED") {
      patch.profileNeedsLookAt = organization.profileNeedsLookAt ?? now;
    }
    // Saving is an answer to what staff said was cleared.
    if (organization.profileNotice) patch.profileNotice = undefined;

    await ctx.db.patch(organization._id, { ...patch, updatedAt: now });
    await logAction(ctx, {
      actorId: user._id,
      action: "ORGANIZATION_PROFILE_UPDATED",
      organizationId: organization._id,
      note: changes.join(", "),
    });
    return null;
  },
});

// What the edit page starts from: what the organization shows now, and whether
// this person may change it. Any member gets an answer (a plain member sees why
// they can't edit); anyone else gets nothing, so the page can't be used to find
// out which organizations exist.
export const getOrganizationProfileForEdit = query({
  args: { slug: v.string() },
  handler: async (ctx, args) => {
    const organization = await ctx.db
      .query("organizations")
      .withIndex("by_slug", (q) => q.eq("slug", args.slug))
      .unique();
    if (!organization) return null;

    const user = await getCurrentUserDoc(ctx);
    if (!user) return null;

    const membership = await ctx.db
      .query("organizationMembers")
      .withIndex("by_organizationId_and_userId", (q) =>
        q.eq("organizationId", organization._id).eq("userId", user._id),
      )
      .unique();
    if (!membership) return null;

    // The pictures as addresses, the same as the public page resolves them.
    const shown = await toPublicOrganization(ctx, organization);

    return {
      _id: organization._id,
      slug: organization.slug,
      name: organization.name,
      isVerified: shown.isVerified,
      // As stored, not as the public page would link it, so it can be edited.
      description: organization.description ?? "",
      website: organization.website ?? "",
      logoUrl: shown.logoUrl,
      heroImageUrl: shown.heroImageUrl,
      role: membership.role,
      canEdit: isOrganizationManager(membership.role),
      // What staff took off the page and why, for the people who can put it
      // right. A plain member doesn't see it.
      notice: isOrganizationManager(membership.role)
        ? (organization.profileNotice ?? null)
        : null,
    };
  },
});

// "Got it" on the notice, without changing anything.
export const dismissProfileNotice = mutation({
  args: { organizationId: v.id("organizations") },
  handler: async (ctx, args): Promise<null> => {
    const { organization } = await requireManagerAccess(
      ctx,
      args.organizationId,
    );
    if (organization.profileNotice) {
      await ctx.db.patch(organization._id, { profileNotice: undefined });
    }
    return null;
  },
});
