import { ConvexError } from "convex/values";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx } from "../_generated/server";
import {
  checkProfileImage,
  describeImageProblem,
  type ImageKind,
} from "@gouplift/shared/organization-images";
import { findPendingUpload } from "./documentFiles";

// A logo, banner, cover photo or profile photo goes through the same upload
// pipeline as the verification documents (documentUploads.ts): the browser
// uploads it, it is registered under the person who uploaded it, and whatever
// nobody claims is deleted after a day. Registering accepts any file a document
// may be, so the stricter rule for pictures is applied here, when the picture is
// claimed. Claiming is also what stops anyone saving a file that isn't theirs
// (another person's photo, whose address is public) as their own picture.

const NOT_UPLOADED = "That picture wasn't uploaded properly. Please try again.";

/**
 * Claims a picture the person uploaded and registered, for use as a logo,
 * banner, cover photo or profile photo: it must be theirs, and what is in
 * storage (the real size, the type the upload declared) must pass the picture
 * rules. Removes its pending-upload row so the clean-up leaves it alone. Call it
 * in the same mutation that saves the id. Throws a message fit to show the
 * person.
 */
export async function claimRegisteredImage(
  ctx: MutationCtx,
  userId: Id<"users">,
  storageId: Id<"_storage">,
  kind: ImageKind,
): Promise<void> {
  const pending = await findPendingUpload(ctx, storageId);
  if (!pending || pending.userId !== userId) {
    throw new ConvexError(NOT_UPLOADED);
  }

  const stored = await ctx.db.system.get("_storage", storageId);
  if (!stored) throw new ConvexError(NOT_UPLOADED);

  const problem = checkProfileImage(
    { type: stored.contentType ?? "", size: stored.size },
    kind,
  );
  if (problem) throw new ConvexError(describeImageProblem(problem, kind));

  await ctx.db.delete(pending._id);
}

/** Deletes a stored picture that is no longer used. Safe if it is already gone. */
export async function deleteStoredImage(
  ctx: MutationCtx,
  storageId: Id<"_storage"> | undefined,
): Promise<void> {
  if (!storageId) return;
  if (await ctx.db.system.get("_storage", storageId)) {
    await ctx.storage.delete(storageId);
  }
}
