"use client";

import { Card, CardContent } from "@/components/ui/card";
import {
  Questionnaire,
  QuestionnaireActions,
  QuestionnaireChoice,
  QuestionnaireChoices,
  QuestionnaireDescription,
  QuestionnaireError,
  QuestionnaireInput,
  QuestionnaireItem,
  QuestionnaireNext,
  QuestionnairePrevious,
  QuestionnaireProgress,
  QuestionnaireSkip,
  QuestionnaireSubmit,
  QuestionnaireTitle,
} from "@/components/ui/questionnaire";
import {
  BENEFICIARY_CHOICES,
  FUNDRAISER_TYPE_CHOICES,
  GOAL_CHOICES,
  COUNTY_CHOICES,
} from "./form-questions";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import React from "react";
import { fundraiserFrontend } from "@/lib/validations/fundraiser";
import {
  defaultEndDateString,
  endOfNairobiDay,
  maxEndDateString,
  minEndDateString,
} from "@/lib/fundraiser-dates";
import { ConvexError } from "convex/values";
import { isKenyaCounty } from "@/lib/constants/kenya-counties";
import { Id } from "@/convex/_generated/dataModel";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import {
  FORM_PATH,
  answersFromForm,
  clearDraft,
  draftStorage,
  parseDraft,
  readRawDraft,
  resumeItem,
  saveDraft,
  splitAnswer,
  type DraftAnswers,
} from "@/lib/fundraiser-draft";
import { signInHref, signUpHref } from "@/lib/safe-redirect";
import { verifyPhoneHref } from "@/lib/verify-phone";
import { FUNDRAISER_NEEDS_PHONE_MESSAGE } from "@/lib/phone";

const OTHER_ORGANIZATION = "OTHER";
const MAX_COVER_BYTES = 5 * 1024 * 1024; // 5MB, same cap as profile photos

const ROLE_LABELS: Record<string, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  MEMBER: "Member",
};

const subscribeToNothing = () => () => {};

/**
 * The form is for everyone. A visitor who isn't signed in answers the questions
 * first and creates an account at the end; the answers are kept on their device
 * while they do, then put back (see lib/fundraiser-draft.ts). It is built in
 * the browser because it depends on who is looking and on what that browser
 * has kept.
 */
export default function FundraiserForm() {
  const inBrowser = React.useSyncExternalStore(
    subscribeToNothing,
    () => true,
    () => false,
  );
  return inBrowser ? <FundraiserFormLoader /> : <FormSkeleton />;
}

function FormSkeleton() {
  return (
    <Card className="overflow-hidden p-0">
      <CardContent className="grid p-0 md:grid-cols-2">
        <div className="space-y-6 p-6 md:p-8">
          <Skeleton className="h-4 w-32" />
          <Skeleton className="h-6 w-3/4" />
          <div className="space-y-3">
            <Skeleton className="h-11 w-full rounded-2xl" />
            <Skeleton className="h-11 w-full rounded-2xl" />
            <Skeleton className="h-11 w-full rounded-2xl" />
          </div>
        </div>
        <Skeleton className="hidden rounded-none md:block" />
      </CardContent>
    </Card>
  );
}

function FundraiserFormLoader() {
  const { data: session, isPending } = authClient.useSession();
  // Read once, when the form opens, so what is kept can't change under the
  // person while they type. Anything old or unreadable is cleared.
  const [kept] = React.useState(() => {
    const raw = readRawDraft(draftStorage());
    const draft = parseDraft(raw, Date.now());
    return { draft, unusable: raw !== null && draft === null };
  });
  const [draft, setDraft] = React.useState<DraftAnswers | null>(kept.draft);
  const [restarts, setRestarts] = React.useState(0);

  React.useEffect(() => {
    if (kept.unusable) clearDraft(draftStorage());
  }, [kept.unusable]);

  if (isPending) return <FormSkeleton />;

  return (
    <FundraiserFormBody
      // Starting over opens a fresh form, not the old one emptied.
      key={restarts}
      signedIn={Boolean(session)}
      phoneConfirmed={session?.user?.phoneNumberVerified === true}
      draft={draft}
      onStartOver={() => {
        clearDraft(draftStorage());
        setDraft(null);
        setRestarts((count) => count + 1);
      }}
    />
  );
}

function FundraiserFormBody({
  signedIn,
  phoneConfirmed,
  draft,
  onStartOver,
}: {
  signedIn: boolean;
  /** Whether their phone number has been confirmed with a code. Publishing needs it. */
  phoneConfirmed: boolean;
  /** What a signed-out visitor answered earlier, to put back. */
  draft: DraftAnswers | null;
  onStartOver: () => void;
}) {
  const router = useRouter();
  const createFundraiser = useMutation(api.fundraiser.createFundraiser);
  const generateUploadUrl = useMutation(api.users.generateUploadUrl);
  // Signed out, there are no organizations of the person's own to list.
  const myOrganizations = useQuery(
    api.organizations.listMyOrganizations,
    signedIn ? {} : "skip",
  );
  const formRef = React.useRef<HTMLFormElement>(null);
  // On a phone you scroll down to reach "Next". The next question then opens
  // at that scroll position, with its title above the screen. Bring the top of
  // the form back into view when that happens.
  const showFormTop = React.useCallback(() => {
    requestAnimationFrame(() => {
      const form = formRef.current;
      if (form && form.getBoundingClientRect().top < 0) {
        form.scrollIntoView({ block: "start" });
      }
    });
  }, []);

  const [beneficiaryType, setBeneficiaryType] = React.useState(
    draft?.beneficiary ?? "",
  );
  const [organizationChoice, setOrganizationChoice] = React.useState("");
  const [coverFile, setCoverFile] = React.useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = React.useState<string | null>(
    null,
  );
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  // Read once, so the suggested date and the allowed range don't shift while
  // the form is open.
  const [openedAt] = React.useState(() => Date.now());
  const resumed = draft !== null;
  // What goes back into the questions. A ready-made choice is ticked; anything
  // else was typed, and goes back in the box beside them. An end date that has
  // gone out of range since is replaced by the suggestion. The county is always
  // one of the list (an older draft may hold a typed place, which is asked
  // again).
  const savedCounty = isKenyaCounty(draft?.location)
    ? draft?.location
    : undefined;
  // The county picked so far, to say so under the question: the list is long,
  // so the pick may be scrolled out of sight.
  const [county, setCounty] = React.useState(savedCounty ?? "");
  const goalAnswer = splitAnswer(draft?.goal ?? "", GOAL_CHOICES);
  const keptEndDate = draft?.endDate ?? "";
  const endDateAnswer =
    /^\d{4}-\d{2}-\d{2}$/.test(keptEndDate) &&
    keptEndDate >= minEndDateString(openedAt) &&
    keptEndDate <= maxEndDateString(openedAt)
      ? keptEndDate
      : defaultEndDateString(openedAt);

  React.useEffect(() => {
    return () => {
      if (coverPreviewUrl) URL.revokeObjectURL(coverPreviewUrl);
    };
  }, [coverPreviewUrl]);

  const isOrgBeneficiary = beneficiaryType === "ORGANIZATION";
  const hasOrganizations = (myOrganizations?.length ?? 0) > 0;

  // Only counts while the beneficiary is still "An organization", so going
  // back and changing that answer can't leave a stale link behind.
  const linkedOrganization = isOrgBeneficiary
    ? myOrganizations?.find((org) => org._id === organizationChoice)
    : undefined;

  // The free-text name/organization step is skipped for "Myself" and when one
  // of the user's own organizations was picked (its name is used instead).
  const needsBeneficiaryDetails =
    beneficiaryType !== "" && beneficiaryType !== "SELF" && !linkedOrganization;

  const beneficiaryCopy = isOrgBeneficiary
    ? {
        title: "What's the organization called?",
        placeholder: "e.g. Kajiado Youth Trust",
      }
    : { title: "Who are they?", placeholder: "Their full name" };

  // "Sign in" is a link away from the form, so what has been answered so far is
  // kept first.
  function keepAnswers() {
    if (!formRef.current) return false;
    return saveDraft(
      draftStorage(),
      answersFromForm(new FormData(formRef.current)),
      Date.now(),
    );
  }

  // Publishing needs a confirmed phone number: keep what has been answered, then
  // go and confirm it. (The cover photo can't be kept, so it is asked again.)
  function sendToConfirmNumber() {
    setSubmitting(true);
    if (!keepAnswers()) {
      toast.warning("Your browser wouldn't keep your answers.", {
        description:
          "You'll need to fill the form in again after you confirm your number.",
      });
    }
    toast.info("Confirm your phone number to publish", {
      description: "We'll text you a code. Your answers are kept.",
    });
    router.push(verifyPhoneHref(FORM_PATH));
  }

  function handleCoverChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0] ?? null;

    if (file) {
      const problem = !file.type.startsWith("image/")
        ? "Please choose an image file."
        : file.size > MAX_COVER_BYTES
          ? "Image must be smaller than 5MB."
          : null;

      if (problem) {
        toast.error(problem);
        input.value = ""; // clear the picker so the same file can be retried
        setCoverFile(null);
        setCoverPreviewUrl(null);
        return;
      }
    }

    setCoverFile(file);
    setCoverPreviewUrl(file ? URL.createObjectURL(file) : null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    const formData = new FormData(event.currentTarget);
    const goalRaw = formData.get("goal");
    const beneficiaryDetails = String(
      formData.get("beneficiaryDetails") ?? "",
    ).trim();

    const candidate = {
      location: String(formData.get("location") ?? "").trim(),
      type: String(formData.get("type") ?? ""),
      beneficiaryType,
      // Keyed off the beneficiary type, not just "is there text", so a name
      // typed earlier can't leak into a fundraiser for "Myself".
      beneficiaryName:
        beneficiaryType === "SOMEONE_ELSE" && beneficiaryDetails
          ? beneficiaryDetails
          : undefined,
      organizationName: isOrgBeneficiary
        ? (linkedOrganization?.name ?? (beneficiaryDetails || undefined))
        : undefined,
      goalAmount: Number(goalRaw ?? 0),
      endDate: String(formData.get("endDate") ?? ""),
      currency: "KES" as const,
      country: "Kenya",
      title: String(formData.get("title") ?? "").trim(),
      story: String(formData.get("story") ?? "").trim(),
      coverImageFile: coverFile ?? undefined,
    };

    const parsed = fundraiserFrontend.safeParse(candidate);
    if (!parsed.success) {
      setFormError(
        parsed.error.issues[0]?.message ??
          "Please check your answers and try again.",
      );
      return;
    }

    const endDate = endOfNairobiDay(parsed.data.endDate);
    if (endDate === null) {
      setFormError("Choose an end date.");
      return;
    }

    if (!signedIn) {
      // No account yet, and nothing is created without one. Keep the answers
      // on this device and go and make one; the form is here again after.
      setSubmitting(true);
      if (!keepAnswers()) {
        toast.warning("Your browser wouldn't keep your answers.", {
          description:
            "You'll need to fill the form in again after you sign up.",
        });
      }
      router.push(signUpHref(FORM_PATH));
      return;
    }

    if (!phoneConfirmed) {
      // Signed in, but publishing needs a phone number confirmed with a code.
      // Keep the answers and go and confirm it; the form is here again after.
      sendToConfirmNumber();
      return;
    }

    setSubmitting(true);
    try {
      let coverImageStorageId: Id<"_storage"> | undefined;

      if (parsed.data.coverImageFile) {
        const uploadUrl = await generateUploadUrl();
        const result = await fetch(uploadUrl, {
          method: "POST",
          headers: { "Content-Type": parsed.data.coverImageFile.type },
          body: parsed.data.coverImageFile,
        });
        if (!result.ok) {
          throw new Error("The cover photo upload failed. Please try again.");
        }
        const { storageId } = (await result.json()) as {
          storageId: Id<"_storage">;
        };
        coverImageStorageId = storageId;
      }

      await createFundraiser({
        title: parsed.data.title,
        tagline: parsed.data.tagline,
        story: parsed.data.story,
        type: parsed.data.type,
        beneficiaryType: parsed.data.beneficiaryType,
        beneficiaryName: parsed.data.beneficiaryName,
        organizationName: parsed.data.organizationName,
        // From state, not parsed.data: the frontend zod schema doesn't know
        // about it. The server re-checks membership either way.
        organizationId: linkedOrganization?._id,
        goalAmount: parsed.data.goalAmount,
        endDate,
        currency: parsed.data.currency,
        location: parsed.data.location,
        country: parsed.data.country,
        coverImageStorageId,
      });

      // Published: the answers kept for it aren't needed any more.
      clearDraft(draftStorage());
      // TODO: adjust if your Fundraisers tab needs a query param, e.g.
      // router.push("/profile?tab=fundraisers")
      toast.success("Fundraiser created!", {
        description: linkedOrganization
          ? `It's now live on your profile and on ${linkedOrganization.name}'s page.`
          : "It's now live on your profile.",
      });
      router.push("/profile");
    } catch (error) {
      const message =
        error instanceof ConvexError
          ? String(error.data)
          : error instanceof Error
            ? error.message
            : "Something went wrong. Please try again.";
      if (message === FUNDRAISER_NEEDS_PHONE_MESSAGE) {
        // The server says the number isn't confirmed (this page thought it was).
        sendToConfirmNumber();
        return;
      }
      setFormError(message);
      toast.error(message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Card className="overflow-hidden p-0">
      <CardContent className="grid p-0 md:grid-cols-2">
        <Questionnaire
          ref={formRef}
          onSubmit={handleSubmit}
          defaultItem={draft ? resumeItem(draft, signedIn) : undefined}
          onItemChange={showFormTop}
          className="flex scroll-mt-24 flex-col p-6 md:p-8"
        >
          <QuestionnaireProgress />

          {(!signedIn || resumed) && (
            <p className="mt-3 text-sm text-muted-foreground">
              {signedIn
                ? "Your earlier answers are back. "
                : resumed
                  ? "We kept your earlier answers. "
                  : "You'll create a free account at the end, to publish. "}
              {resumed && (
                <>
                  <button
                    type="button"
                    onClick={onStartOver}
                    className="rounded-sm underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    Start over
                  </button>
                  .{" "}
                </>
              )}
              {!signedIn && (
                <>
                  Already have an account?{" "}
                  <Link
                    href={signInHref(FORM_PATH)}
                    onClick={keepAnswers}
                    className="rounded-sm underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    Sign in
                  </Link>
                  .
                </>
              )}
            </p>
          )}

          {signedIn && !phoneConfirmed && (
            <p className="mt-3 rounded-md border bg-muted/50 p-3 text-sm text-muted-foreground">
              To publish, you&apos;ll need to confirm your phone number with a
              code we text you.{" "}
              <Link
                href={verifyPhoneHref(FORM_PATH)}
                onClick={keepAnswers}
                className="rounded-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2"
              >
                Confirm it now
              </Link>{" "}
              and your answers will be kept.
            </p>
          )}

          {/* Fixed-height, scrollable question area. Without this, the card
              resizes on every Next/Previous because each item has a
              different amount of content (13 choices vs. one input).
              "type" has the most content and will scroll within this box
              on shorter screens — that's expected, not a bug. */}
          <div className="min-h-[26rem] flex-1 overflow-y-auto py-6 md:min-h-[30rem]">
            <QuestionnaireItem name="location" required>
              <QuestionnaireTitle>
                Which county are you fundraising from?
              </QuestionnaireTitle>
              <QuestionnaireDescription>
                {county
                  ? `You chose ${county}.`
                  : "Choose one. They are listed A to Z."}
              </QuestionnaireDescription>
              {/* A scrolling box, so 47 counties don't make the form taller
                  than the other questions (and leave the page scrolled down
                  when you move on). The padding keeps the focus ring from
                  being clipped. */}
              <QuestionnaireChoices className="-m-1 max-h-[22rem] grid-cols-2 overflow-y-auto overscroll-contain p-1">
                {COUNTY_CHOICES.map((choice) => (
                  <QuestionnaireChoice
                    key={choice.value}
                    value={choice.value}
                    defaultChecked={savedCounty === choice.value}
                    onChange={(event) => {
                      if (event.target.checked) setCounty(choice.value);
                    }}
                  >
                    <span className="font-medium">{choice.label}</span>
                  </QuestionnaireChoice>
                ))}
              </QuestionnaireChoices>
              <QuestionnaireError />
            </QuestionnaireItem>

            <QuestionnaireItem name="type" required>
              <QuestionnaireTitle>
                What kind of fundraiser is this?
              </QuestionnaireTitle>
              <QuestionnaireDescription>
                Choose the closest category.
              </QuestionnaireDescription>
              <QuestionnaireChoices>
                {FUNDRAISER_TYPE_CHOICES.map((choice) => (
                  <QuestionnaireChoice
                    key={choice.value}
                    value={choice.value}
                    defaultChecked={draft?.type === choice.value}
                  >
                    <span className="font-medium">{choice.label}</span>
                    <span className="text-muted-foreground">
                      {choice.description}
                    </span>
                  </QuestionnaireChoice>
                ))}
              </QuestionnaireChoices>
              <QuestionnaireError />
            </QuestionnaireItem>

            <QuestionnaireItem name="beneficiary" required>
              <QuestionnaireTitle>
                Who is this fundraiser for?
              </QuestionnaireTitle>
              <QuestionnaireChoices>
                {BENEFICIARY_CHOICES.map((choice) => (
                  <QuestionnaireChoice
                    key={choice.value}
                    value={choice.value}
                    defaultChecked={draft?.beneficiary === choice.value}
                    onChange={() => setBeneficiaryType(choice.value)}
                  >
                    <span className="font-medium">{choice.label}</span>
                    <span className="text-muted-foreground">
                      {choice.description}
                    </span>
                  </QuestionnaireChoice>
                ))}
              </QuestionnaireChoices>
              <QuestionnaireError />
            </QuestionnaireItem>

            {/* Only shown for "An organization" when the user belongs to at
                least one. Everyone else goes straight to the details step. */}
            <QuestionnaireItem
              name="organization"
              required={isOrgBeneficiary && hasOrganizations}
              disabled={!isOrgBeneficiary || !hasOrganizations}
            >
              <QuestionnaireTitle>
                Is this on behalf of one of your organizations?
              </QuestionnaireTitle>
              <QuestionnaireDescription>
                It will appear on the organization&apos;s public page.{" "}
                <Link
                  href="/organizations/new"
                  target="_blank"
                  className="underline underline-offset-4"
                >
                  Create an organization
                </Link>
              </QuestionnaireDescription>
              <QuestionnaireChoices>
                {myOrganizations?.map((organization) => (
                  <QuestionnaireChoice
                    key={organization._id}
                    value={organization._id}
                    onChange={() => setOrganizationChoice(organization._id)}
                  >
                    <span className="font-medium">{organization.name}</span>
                    <span className="text-muted-foreground">
                      {organization.isVerified ? "Verified · " : ""}
                      {ROLE_LABELS[organization.role] ?? organization.role}
                    </span>
                  </QuestionnaireChoice>
                ))}
                <QuestionnaireChoice
                  value={OTHER_ORGANIZATION}
                  onChange={() => setOrganizationChoice(OTHER_ORGANIZATION)}
                >
                  <span className="font-medium">A different organization</span>
                  <span className="text-muted-foreground">
                    You&apos;ll enter its name next.
                  </span>
                </QuestionnaireChoice>
              </QuestionnaireChoices>
              <QuestionnaireError />
            </QuestionnaireItem>

            <QuestionnaireItem
              name="beneficiaryDetails"
              required={needsBeneficiaryDetails}
              disabled={!needsBeneficiaryDetails}
            >
              <QuestionnaireTitle>{beneficiaryCopy.title}</QuestionnaireTitle>
              <QuestionnaireInput
                aria-label={beneficiaryCopy.title}
                placeholder={beneficiaryCopy.placeholder}
                defaultValue={draft?.beneficiaryDetails ?? ""}
              />
              <QuestionnaireError />
            </QuestionnaireItem>

            <QuestionnaireItem name="goal" required>
              <QuestionnaireTitle>
                What&apos;s your fundraising goal?
              </QuestionnaireTitle>
              <QuestionnaireDescription>
                Amounts are in Kenyan shillings.
              </QuestionnaireDescription>
              <QuestionnaireChoices>
                {GOAL_CHOICES.map((choice) => (
                  <QuestionnaireChoice
                    key={choice.value}
                    value={choice.value}
                    defaultChecked={goalAnswer.choice === choice.value}
                  >
                    <span className="font-medium">{choice.label}</span>
                  </QuestionnaireChoice>
                ))}
                <QuestionnaireInput
                  type="number"
                  aria-label="Custom goal amount"
                  placeholder="Custom amount"
                  defaultValue={goalAnswer.custom}
                />
              </QuestionnaireChoices>
              <QuestionnaireError />
            </QuestionnaireItem>

            <QuestionnaireItem name="endDate" required>
              <QuestionnaireTitle>When should it end?</QuestionnaireTitle>
              <QuestionnaireDescription>
                Donations stop at the end of this day, Nairobi time. You can
                move it later while the fundraiser is still running, up to a
                year from today.
              </QuestionnaireDescription>
              <QuestionnaireInput
                type="date"
                aria-label="Fundraiser end date"
                defaultValue={endDateAnswer}
                min={minEndDateString(openedAt)}
                max={maxEndDateString(openedAt)}
              />
              <QuestionnaireError>
                Choose an end date to continue.
              </QuestionnaireError>
            </QuestionnaireItem>

            {/* Not asked while signed out: uploading needs an account. Coming
                back from signing up, it can be skipped (and added later by
                editing the fundraiser), so the person can go straight on to
                publish. */}
            <QuestionnaireItem
              name="coverPhoto"
              required={!resumed}
              disabled={!signedIn}
            >
              <QuestionnaireTitle>Add a cover photo</QuestionnaireTitle>
              <QuestionnaireDescription>
                A clear photo helps donors trust your fundraiser. Images only,
                up to 5MB.
                {resumed &&
                  " You can skip this and add one later, by editing your fundraiser."}
              </QuestionnaireDescription>
              <Input
                type="file"
                accept="image/*"
                aria-label="Cover photo"
                onChange={handleCoverChange}
              />
              {/* Questionnaire only recognizes its own Choice/Input controls
                  as "answered" — it can't see the file input above. This
                  hidden input mirrors the selected filename so `required`
                  actually works (and clears) instead of blocking forever. */}
              <QuestionnaireInput
                aria-hidden="true"
                tabIndex={-1}
                readOnly
                className="sr-only"
                value={coverFile?.name ?? ""}
              />
              <QuestionnaireError>
                {resumed
                  ? "Add a photo, or skip this question."
                  : "Add a cover photo to continue."}
              </QuestionnaireError>
            </QuestionnaireItem>

            <QuestionnaireItem name="title" required>
              <QuestionnaireTitle>
                Give your fundraiser a title
              </QuestionnaireTitle>
              <QuestionnaireDescription>
                Up to 40 characters.
              </QuestionnaireDescription>
              <QuestionnaireInput
                aria-label="Fundraiser title"
                placeholder="e.g. Help Wanjiru walk again"
                maxLength={40}
                defaultValue={draft?.title ?? ""}
              />
              <QuestionnaireError />
            </QuestionnaireItem>

            <QuestionnaireItem name="story" required>
              <QuestionnaireTitle>Tell your story</QuestionnaireTitle>
              <QuestionnaireDescription>
                At least 50 characters.
              </QuestionnaireDescription>
              <QuestionnaireInput
                aria-label="Your story"
                placeholder="Share what happened and how the funds will help…"
                defaultValue={draft?.story ?? ""}
                render={<Textarea className="min-h-40" />}
              />
              <QuestionnaireError />
            </QuestionnaireItem>
          </div>

          {formError && (
            <p role="alert" className="text-sm text-destructive">
              {formError}
            </p>
          )}

          <QuestionnaireActions>
            <QuestionnairePrevious />
            <QuestionnaireSkip />
            <QuestionnaireNext />
            <QuestionnaireSubmit disabled={submitting}>
              {signedIn
                ? submitting
                  ? "Creating…"
                  : "Create fundraiser"
                : submitting
                  ? "Saving…"
                  : "Create account and publish"}
            </QuestionnaireSubmit>
          </QuestionnaireActions>
        </Questionnaire>

        <div className="relative hidden bg-muted md:block">
          {coverPreviewUrl ? (
            // next/image doesn't support blob: URLs, so this stays a plain
            // <img> — it's a local, already-in-memory preview anyway, not
            // something that needs Next's remote-image optimization.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={coverPreviewUrl}
              alt="Fundraiser cover"
              className="h-full w-full object-cover dark:brightness-[0.8]"
            />
          ) : (
            <div className="relative flex h-full items-center justify-center p-8 text-center text-sm text-white">
              <Image
                src="https://images.unsplash.com/photo-1613803161619-ffc734b8963e?q=80&w=436&auto=format&fit=crop&ixlib=rb-4.1.0&ixid=M3wxMjA3fDB8MHxwaG90by1wYWdlfHx8fGVufDB8fHx8fA%3D%3D"
                alt="Fundraiser cover placeholder"
                fill
                priority
                className="object-cover brightness-50 dark:brightness-[0.3] dark:grayscale"
              />
              <span className="relative z-10 font-medium drop-shadow-md">
                {signedIn
                  ? "Your cover photo will show up here once you add one."
                  : "You'll add your cover photo after you create your account."}
              </span>
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
