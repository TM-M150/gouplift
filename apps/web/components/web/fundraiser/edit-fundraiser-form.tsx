"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { toast } from "sonner";
import { ConvexError } from "convex/values";
import { IconArrowBackUp, IconPhotoPlus, IconTrash } from "@tabler/icons-react";

import { api } from "@gouplift/backend/api";
import type { Doc, Id } from "@gouplift/backend/dataModel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { AuthNotice } from "@/components/web/auth/auth-form-parts";
import { FormShell } from "@/components/web/form-shell";
import { FundraiserPreview } from "@/components/web/fundraiser/fundraiser-preview";
import {
  INPUT_CLASS,
  KycField,
  describedBy,
} from "@/components/web/kyc/kyc-parts";
import { useDocumentUpload } from "@/components/web/kyc/use-document-upload";
import { useLeaveWarning } from "@/components/web/kyc/use-leave-warning";
import { COUNTY_CHOICES, FUNDRAISER_TYPE_CHOICES } from "./form-questions";
import { cn } from "@/lib/utils";
import {
  countyProblem,
  isKenyaCounty,
} from "@gouplift/shared/constants/kenya-counties";
import { nairobiDateString } from "@gouplift/shared/fundraiser-dates";
import { fundraiserUpdateSchema } from "@gouplift/shared/validations/fundraiser";
import {
  COVER_PHOTO,
  checkChosenPhoto,
  preparePhoto,
} from "@/lib/image-resize";

const MIN_STORY_LENGTH = 50; // the same minimum the story is checked against

// On a phone the questions sit on the page itself: a box inside the page
// margins only takes width the answers need. (Same as the create form.)
const FLAT_ON_PHONE =
  "max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none";

const kes = new Intl.NumberFormat("en-KE", {
  style: "currency",
  currency: "KES",
  maximumFractionDigits: 0,
});

type FieldName =
  "cover" | "title" | "tagline" | "type" | "location" | "goalAmount" | "story";
type FieldErrors = Partial<Record<FieldName, string>>;

// The order the fields are on the page, for moving to the first one that is
// wrong.
const FIELD_ORDER: FieldName[] = [
  "cover",
  "title",
  "tagline",
  "type",
  "location",
  "goalAmount",
  "story",
];

interface EditFundraiserFormProps {
  fundraiser: Doc<"fundraisers"> & { coverImageUrl: string | null };
}

export function EditFundraiserForm({ fundraiser }: EditFundraiserFormProps) {
  const router = useRouter();
  const updateFundraiser = useMutation(api.fundraiser.updateFundraiser);
  // The photo goes through the checked upload flow: upload, then register, so
  // the server confirms it is a real picture of an allowed size before the
  // fundraiser is saved with it.
  const { upload } = useDocumentUpload();

  const [title, setTitle] = React.useState(fundraiser.title);
  const [tagline, setTagline] = React.useState(fundraiser.tagline ?? "");
  const [type, setType] = React.useState(fundraiser.type);
  const [location, setLocation] = React.useState(fundraiser.location ?? "");
  const [goalAmount, setGoalAmount] = React.useState(
    String(fundraiser.goalAmount),
  );
  const [story, setStory] = React.useState(fundraiser.story);
  const [coverFile, setCoverFile] = React.useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = React.useState<string | null>(
    null,
  );
  // A chosen photo is made smaller first (see preparePhoto). The count tells a
  // photo chosen a moment ago from one chosen since, so a slow one finishing
  // late can't replace the newer choice.
  const [coverPreparing, setCoverPreparing] = React.useState(false);
  const coverChoice = React.useRef(0);
  const coverInputRef = React.useRef<HTMLInputElement>(null);
  const [submitting, setSubmitting] = React.useState(false);
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [formError, setFormError] = React.useState<string | null>(null);

  React.useEffect(() => {
    return () => {
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [coverPreviewUrl]);

  // Closing the tab with edits that aren't saved loses them.
  const changed =
    title !== fundraiser.title ||
    tagline !== (fundraiser.tagline ?? "") ||
    type !== fundraiser.type ||
    location !== (fundraiser.location ?? "") ||
    goalAmount !== String(fundraiser.goalAmount) ||
    story !== fundraiser.story ||
    coverFile !== null;
  useLeaveWarning(changed);

  /** Changing an answer takes its red message away. */
  function clearError(field: FieldName) {
    setErrors((current) =>
      current[field] === undefined
        ? current
        : { ...current, [field]: undefined },
    );
  }

  function clearCover() {
    if (coverInputRef.current) coverInputRef.current.value = ""; // so the same file can be retried
    setCoverFile(null);
    setCoverPreviewUrl(null);
  }

  async function handleCoverChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    const choice = ++coverChoice.current;

    clearError("cover");
    setFormError(null);
    if (!file) {
      setCoverPreparing(false);
      clearCover();
      return;
    }

    const problem = checkChosenPhoto(file, COVER_PHOTO);
    if (problem) {
      setCoverPreparing(false);
      clearCover();
      setErrors((current) => ({ ...current, cover: problem }));
      return;
    }

    setCoverPreparing(true);
    try {
      const prepared = await preparePhoto(file, COVER_PHOTO);
      if (choice !== coverChoice.current) return;
      setCoverFile(prepared);
      setCoverPreviewUrl(URL.createObjectURL(prepared));
    } catch (error) {
      if (choice !== coverChoice.current) return;
      clearCover();
      setErrors((current) => ({
        ...current,
        cover:
          error instanceof Error
            ? error.message
            : "We couldn't use that photo.",
      }));
    } finally {
      if (choice === coverChoice.current) setCoverPreparing(false);
    }
  }

  /** Back to the photo the fundraiser already has. */
  function keepCurrentCover() {
    coverChoice.current++; // a photo still being made ready is no longer wanted
    setCoverPreparing(false);
    clearCover();
    clearError("cover");
  }

  /** Shows the messages and moves to the first field that has one. */
  function showErrors(found: FieldErrors) {
    setErrors(found);
    const first = FIELD_ORDER.find((field) => found[field]);
    if (!first) return;
    // The photo picker is a hidden input inside a label: its label is the
    // thing to bring into view.
    const target =
      first === "cover"
        ? coverInputRef.current?.closest("label")
        : document.getElementById(first);
    // Focusing scrolls too, and by the least it can: that leaves the field
    // under the sticky header. So focus without scrolling, then centre it.
    if (first !== "cover")
      (target as HTMLElement | null)?.focus({ preventScroll: true });
    target?.scrollIntoView({
      block: "center",
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (coverPreparing) {
      // Without this a photo still being made ready would be left out of the save.
      setFormError("Your cover photo is still getting ready. One moment.");
      return;
    }

    const candidate = {
      title: title.trim(),
      tagline: tagline.trim() || undefined,
      story: story.trim(),
      type,
      goalAmount: Number(goalAmount),
      location: location.trim() || undefined,
      coverImageFile: coverFile ?? undefined,
    };

    const parsed = fundraiserUpdateSchema.safeParse(candidate);
    if (!parsed.success) {
      const found: FieldErrors = {};
      for (const issue of parsed.error.issues) {
        const field = issue.path[0];
        if (
          typeof field === "string" &&
          FIELD_ORDER.includes(field as FieldName) &&
          !found[field as FieldName]
        ) {
          found[field as FieldName] = issue.message;
        }
      }
      if (Object.keys(found).length === 0) {
        setFormError(
          parsed.error.issues[0]?.message ?? "Please check your answers.",
        );
      } else {
        showErrors(found);
      }
      return;
    }

    const placeProblem = countyProblem(
      parsed.data.location,
      fundraiser.location,
    );
    if (placeProblem) {
      showErrors({ location: placeProblem });
      return;
    }

    setErrors({});
    setSubmitting(true);
    try {
      let coverImageStorageId: Id<"_storage"> | undefined;

      if (coverFile) coverImageStorageId = await upload(coverFile);

      await updateFundraiser({
        fundraiserId: fundraiser._id,
        title: parsed.data.title,
        tagline: parsed.data.tagline,
        story: parsed.data.story,
        type: parsed.data.type,
        location: parsed.data.location,
        goalAmount: parsed.data.goalAmount,
        coverImageStorageId,
      });

      toast.success("Fundraiser updated!");
      router.push(`/fundraiser/${fundraiser._id}`);
    } catch (error) {
      const message =
        error instanceof ConvexError
          ? String(error.data)
          : error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.";
      setFormError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  // The county the fundraiser was given before counties were a list: it
  // stays choosable until the owner picks a county.
  const legacyPlace =
    fundraiser.location && !isKenyaCounty(fundraiser.location)
      ? fundraiser.location
      : null;
  const countyItems = [
    ...(legacyPlace
      ? [{ value: legacyPlace, label: `${legacyPlace} (current)` }]
      : []),
    ...COUNTY_CHOICES,
  ];

  const shownCover = coverPreviewUrl ?? fundraiser.coverImageUrl;
  const forName =
    fundraiser.beneficiaryType === "SOMEONE_ELSE"
      ? (fundraiser.beneficiaryName ?? "")
      : fundraiser.beneficiaryType === "ORGANIZATION"
        ? (fundraiser.organizationName ?? "")
        : "";

  return (
    <FormShell
      className={FLAT_ON_PHONE}
      preview={
        <FundraiserPreview
          county={isKenyaCounty(location) ? location : ""}
          type={type}
          title={title}
          story={story}
          goal={goalAmount}
          endDate={
            fundraiser.endDate ? nairobiDateString(fundraiser.endDate) : ""
          }
          forName={forName}
          coverUrl={shownCover}
          coverNote="Add a cover photo to show here."
          heading="How it looks now"
          intro="This is roughly how donors will see it after you save. It follows your changes as you type."
          raised={fundraiser.amountRaised}
        />
      }
    >
      <form
        onSubmit={handleSubmit}
        noValidate
        className="flex flex-col gap-6 py-2 sm:p-8 lg:p-10"
      >
        <KycField
          id="cover"
          label="Cover photo"
          error={errors.cover}
          hint="A clear photo helps donors trust your fundraiser. A large photo is fine: we make it smaller for you."
        >
          {/* The whole box is the file picker. It shows the photo that will be
              used, so a phone (which has no preview panel) sees it too. */}
          <label
            className={cn(
              "relative flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed px-6 text-center transition-colors has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50",
              shownCover
                ? "border-transparent"
                : "border-primary/25 bg-mint hover:border-primary/50",
              errors.cover && "border-destructive",
            )}
          >
            <input
              ref={coverInputRef}
              id="cover"
              type="file"
              accept="image/*"
              aria-label="Cover photo"
              className="sr-only"
              aria-describedby={describedBy("cover", errors.cover, "hint")}
              onChange={handleCoverChange}
            />
            {shownCover ? (
              <>
                {/* The saved photo, or a local one already in memory: next/image
                    can't show the second, and the first is shown the same way. */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={shownCover}
                  alt={coverFile ? "Your new cover photo" : title}
                  className="absolute inset-0 size-full object-cover"
                />
                <span className="relative mt-auto mb-3 rounded-full bg-black/65 px-3 py-1 text-xs font-medium text-white">
                  Change photo
                </span>
              </>
            ) : (
              <>
                <IconPhotoPlus className="size-8 text-primary" aria-hidden />
                <span className="font-medium">Choose a photo</span>
                <span className="text-sm text-foreground/70">
                  Tap here to pick one from your phone or computer
                </span>
              </>
            )}
            {coverPreparing && (
              <span
                role="status"
                className="absolute inset-0 grid place-items-center bg-black/60 px-4 text-sm font-medium text-white"
              >
                Getting your photo ready…
              </span>
            )}
          </label>
          {coverFile && (
            <Button
              type="button"
              variant="ghost"
              className="w-fit text-muted-foreground"
              onClick={keepCurrentCover}
            >
              {fundraiser.coverImageUrl ? (
                <>
                  <IconArrowBackUp aria-hidden />
                  Keep my current photo
                </>
              ) : (
                <>
                  <IconTrash aria-hidden />
                  Remove photo
                </>
              )}
            </Button>
          )}
        </KycField>

        <KycField
          id="title"
          label="Title"
          error={errors.title}
          hint="Short and clear works best."
          aside={`${title.length} of 40`}
        >
          <Input
            id="title"
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              clearError("title");
            }}
            maxLength={40}
            className={INPUT_CLASS}
            aria-invalid={!!errors.title}
            aria-describedby={describedBy("title", errors.title, "hint")}
          />
        </KycField>

        <KycField
          id="tagline"
          label="Tagline (optional)"
          error={errors.tagline}
          hint="One line that sits under the title."
          aside={`${tagline.length} of 150`}
        >
          <Input
            id="tagline"
            value={tagline}
            onChange={(event) => {
              setTagline(event.target.value);
              clearError("tagline");
            }}
            maxLength={150}
            className={INPUT_CLASS}
            aria-invalid={!!errors.tagline}
            aria-describedby={describedBy("tagline", errors.tagline, "hint")}
          />
        </KycField>

        <div className="grid gap-6 sm:grid-cols-2">
          <KycField id="type" label="Category" error={errors.type}>
            <Select
              items={FUNDRAISER_TYPE_CHOICES}
              value={type}
              onValueChange={(value) => {
                if (value === null) return;
                setType(value);
                clearError("type");
              }}
            >
              <SelectTrigger
                id="type"
                className="h-11 w-full px-3.5"
                aria-invalid={!!errors.type}
                aria-describedby={describedBy("type", errors.type)}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {FUNDRAISER_TYPE_CHOICES.map((choice) => (
                  <SelectItem key={choice.value} value={choice.value}>
                    {choice.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </KycField>

          <KycField id="location" label="County" error={errors.location}>
            <Select
              items={countyItems}
              value={location || null}
              onValueChange={(value) => {
                if (value === null) return;
                setLocation(value);
                clearError("location");
              }}
            >
              <SelectTrigger
                id="location"
                className="h-11 w-full px-3.5"
                aria-invalid={!!errors.location}
                aria-describedby={describedBy("location", errors.location)}
              >
                <SelectValue placeholder="Choose a county" />
              </SelectTrigger>
              <SelectContent alignItemWithTrigger={false}>
                {countyItems.map((choice) => (
                  <SelectItem key={choice.value} value={choice.value}>
                    {choice.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </KycField>
        </div>

        <KycField
          id="goalAmount"
          label="Goal"
          error={errors.goalAmount}
          hint={
            fundraiser.amountRaised > 0
              ? `You have raised ${kes.format(fundraiser.amountRaised)} so far. Amounts are in Kenyan shillings.`
              : "Amounts are in Kenyan shillings."
          }
        >
          <div className="relative">
            <span
              aria-hidden
              className="pointer-events-none absolute inset-y-0 left-3.5 flex items-center text-sm font-medium text-muted-foreground"
            >
              KES
            </span>
            <Input
              id="goalAmount"
              type="number"
              inputMode="numeric"
              min={1}
              value={goalAmount}
              onChange={(event) => {
                setGoalAmount(event.target.value);
                clearError("goalAmount");
              }}
              className={cn(INPUT_CLASS, "pl-14")}
              aria-invalid={!!errors.goalAmount}
              aria-describedby={describedBy(
                "goalAmount",
                errors.goalAmount,
                "hint",
              )}
            />
          </div>
        </KycField>

        <KycField
          id="story"
          label="Your story"
          error={errors.story}
          aside={
            story.trim().length >= MIN_STORY_LENGTH
              ? `${story.trim().length} characters`
              : `${MIN_STORY_LENGTH - story.trim().length} more characters needed`
          }
        >
          <Textarea
            id="story"
            value={story}
            onChange={(event) => {
              setStory(event.target.value);
              clearError("story");
            }}
            className="h-auto min-h-48 border-input bg-background px-3.5 py-3"
            aria-invalid={!!errors.story}
            aria-describedby={describedBy("story", errors.story)}
          />
        </KycField>

        {formError && <AuthNotice>{formError}</AuthNotice>}

        {/* On a phone the buttons stay at the foot of the screen, so Save is
            never below the fold under a long story. Wider screens keep them in
            the flow. */}
        <div className="sticky bottom-0 z-20 -mx-4 flex items-center justify-end gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:z-auto sm:mx-0 sm:border-t-0 sm:bg-transparent sm:p-0">
          <Link
            href={`/fundraiser/${fundraiser._id}`}
            className={buttonVariants({ variant: "ghost", size: "lg" })}
          >
            Cancel
          </Link>
          <Button
            type="submit"
            size="lg"
            className="max-sm:flex-1"
            disabled={submitting || coverPreparing}
          >
            {submitting ? "Saving..." : "Save changes"}
          </Button>
        </div>
      </form>
    </FormShell>
  );
}
