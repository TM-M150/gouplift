import { ConvexError, v } from "convex/values";
import { mutation } from "./_generated/server";
import { logAction } from "./lib/adminAudit";
import { isPartOfOrganization } from "./lib/orgAccess";
import { requireStaff } from "./lib/staff";

// An organization's registration number and country are shown on its public
// page only after a reviewer has confirmed they match the certificate (see
// toPublicRegistration). Verifying an organization now includes that check, so
// it is ticked for every organization verified from here on. This is for the
// ones verified before it existed: a reviewer looks at the certificate again
// and confirms, and the number appears. Nothing else about the verification
// changes.
//
// Staff who belong to an organization don't decide on it.

/**
 * Records that the registration number and country on a verified
 * organization's record match its registration certificate, which puts both on
 * its public page.
 */
export const confirmDetails = mutation({
  args: { organizationId: v.id("organizations") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const staff = await requireStaff(ctx);

    const organization = await ctx.db.get(args.organizationId);
    if (!organization) throw new ConvexError("Organization not found.");
    if (await isPartOfOrganization(ctx, staff._id, organization)) {
      throw new ConvexError(
        "You can't decide on an organization you belong to.",
      );
    }
    if (organization.verificationStatus !== "VERIFIED") {
      throw new ConvexError(
        "Only a verified organization's registration details are shown. Confirm them when verifying it.",
      );
    }
    if (
      !organization.organizationType ||
      organization.organizationType === "OTHER"
    ) {
      throw new ConvexError(
        "The registration number of this type of organization isn't shown publicly.",
      );
    }
    const number = organization.registrationNumber?.trim();
    if (!number) {
      throw new ConvexError(
        "This organization has no registration number on record.",
      );
    }

    const confirmed = organization.confirmedChecks ?? [];
    if (confirmed.includes("REGISTRATION_DETAILS_MATCH")) {
      throw new ConvexError("These details are already confirmed.");
    }

    await ctx.db.patch(organization._id, {
      confirmedChecks: [...confirmed, "REGISTRATION_DETAILS_MATCH"],
    });
    await logAction(ctx, {
      actorId: staff._id,
      action: "ORGANIZATION_REGISTRATION_CONFIRMED",
      organizationId: organization._id,
      note: `Registration number ${number}${
        organization.registeredCountry
          ? ` and country ${organization.registeredCountry}`
          : ""
      } match the certificate.`,
    });
    return null;
  },
});
