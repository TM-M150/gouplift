import { ConvexError } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { Doc, Id } from "../_generated/dataModel";
import { safeGetConfirmedAuthUser } from "./phoneConfirmed";

export const NOT_ORGANIZATION_OWNER =
  "Only the organization's owner can do this.";

// The signed-in user and the organization, but only when that user is the
// organization's OWNER. Everything is derived on the server from the session;
// nothing about who is asking comes from the caller.
//
// Returns null (rather than saying which part failed) so a stranger can't use
// the difference to learn that an organization or endpoint exists.
export async function getOwnerAccess(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
): Promise<{
  user: Doc<"users">;
  organization: Doc<"organizations">;
} | null> {
  const authUser = await safeGetConfirmedAuthUser(ctx);
  if (!authUser) return null;

  const user = await ctx.db
    .query("users")
    .withIndex("by_authUserId", (q) => q.eq("authUserId", authUser._id))
    .unique();
  if (!user) return null;

  const membership = await ctx.db
    .query("organizationMembers")
    .withIndex("by_organizationId_and_userId", (q) =>
      q.eq("organizationId", organizationId).eq("userId", user._id),
    )
    .unique();
  if (membership?.role !== "OWNER") return null;

  const organization = await ctx.db.get(organizationId);
  if (!organization) return null;

  return { user, organization };
}

export const NOT_ORGANIZATION_MANAGER =
  "Only the organization's owner or an admin can do this.";

/** Whether a member's role (in the organization, not on the platform) may manage its public profile. */
export function isOrganizationManager(
  role: Doc<"organizationMembers">["role"] | undefined,
): role is "OWNER" | "ADMIN" {
  return role === "OWNER" || role === "ADMIN";
}

// Like getOwnerAccess, but an ADMIN of the organization may act too. For what
// the organization shows the public (its profile), not for money or its
// verification, which stay with the owner.
export async function getManagerAccess(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
): Promise<{
  user: Doc<"users">;
  organization: Doc<"organizations">;
  role: "OWNER" | "ADMIN";
} | null> {
  const authUser = await safeGetConfirmedAuthUser(ctx);
  if (!authUser) return null;

  const user = await ctx.db
    .query("users")
    .withIndex("by_authUserId", (q) => q.eq("authUserId", authUser._id))
    .unique();
  if (!user) return null;

  const membership = await ctx.db
    .query("organizationMembers")
    .withIndex("by_organizationId_and_userId", (q) =>
      q.eq("organizationId", organizationId).eq("userId", user._id),
    )
    .unique();
  if (!isOrganizationManager(membership?.role)) return null;

  const organization = await ctx.db.get(organizationId);
  if (!organization) return null;

  return { user, organization, role: membership.role };
}

export async function requireManagerAccess(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
) {
  const access = await getManagerAccess(ctx, organizationId);
  if (!access) throw new ConvexError(NOT_ORGANIZATION_MANAGER);
  return access;
}

export async function requireOwnerAccess(
  ctx: QueryCtx | MutationCtx,
  organizationId: Id<"organizations">,
) {
  const access = await getOwnerAccess(ctx, organizationId);
  if (!access) throw new ConvexError(NOT_ORGANIZATION_OWNER);
  return access;
}

// Whether a person is part of an organization: the one who created it, or a
// member of it whatever their role there. For what they may not do to it, such
// as reporting it or, if they are staff, deciding on it.
export async function isPartOfOrganization(
  ctx: QueryCtx | MutationCtx,
  userId: Id<"users">,
  organization: Doc<"organizations">,
): Promise<boolean> {
  if (organization.createdBy === userId) return true;
  const membership = await ctx.db
    .query("organizationMembers")
    .withIndex("by_organizationId_and_userId", (q) =>
      q.eq("organizationId", organization._id).eq("userId", userId),
    )
    .unique();
  return membership !== null;
}
