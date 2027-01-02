"use client";

import {
  IconArrowLeft,
  IconArrowRight,
  IconPhotoPlus,
  IconTrash,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { AuthNotice } from "@/components/web/auth/auth-form-parts";
import { FormShell } from "@/components/web/form-shell";
import { FundraiserPreview } from "@/components/web/fundraiser/fundraiser-preview";
import { cn } from "@/lib/utils";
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
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@gouplift/backend/api";
import React from "react";
import { fundraiserFrontend } from "@gouplift/shared/validations/fundraiser";
import {
  defaultEndDateString,
  endOfNairobiDay,
  maxEndDateString,
  minEndDateString,
} from "@gouplift/shared/fundraiser-dates";
import { ConvexError } from "convex/values";
import { isKenyaCounty } from "@gouplift/shared/constants/kenya-counties";
import { Id } from "@gouplift/backend/dataModel";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { authClient } from "@/lib/auth-client";
import { useDocumentUpload } from "@/components/web/kyc/use-document-upload";
import {
  COVER_PHOTO,
  checkChosenPhoto,
  preparePhoto,
} from "@/lib/image-resize";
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
import { signInHref, signUpHref } from "@gouplift/shared/safe-redirect";
import { verifyPhoneHref } from "@gouplift/shared/verify-phone";
import { FUNDRAISER_NEEDS_PHONE_MESSAGE } from "@gouplift/shared/phone";
import {
  LEGAL_ACCEPT_REQUIRED_MESSAGE,
  OTHERS_CONSENT_REQUIRED_MESSAGE,
  needsOthersConsent,
} from "@gouplift/shared/legal";
import { LegalAgreementBox } from "@/components/web/legal/legal-agreement-box";
import { OthersConsentBox } from "@/components/web/legal/others-consent-box";
import { focusFieldElement } from "@/components/web/focus-field";

const OTHER_ORGANIZATION = "OTHER";

const ROLE_LABELS: Record<string, string> = {
  OWNER: "Owner",
  ADMIN: "Admin",
  MEMBER: "Member",
};

const MIN_STORY_LENGTH = 50; // the same minimum the story is checked against

// What every question shares, so they all look alike.
const TITLE_CLASS = "text-xl font-semibold tracking-tight sm:text-2xl";
const LINK_CLASS =
  "rounded-sm underline underline-offset-4 hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-2";
// A ready-made answer: white until ticked, then the deep-green outline on mint.
const CHOICE_CLASS =
  "bg-background hover:bg-muted/60 data-checked:border-primary data-checked:bg-mint data-checked:ring-1 data-checked:ring-primary data-checked:hover:bg-mint";
// The small line under an answer. Darker than the usual grey, which is too
// faint on the mint a ticked answer turns.
const CHOICE_NOTE_CLASS = "text-foreground/70";
const TEXT_INPUT_CLASS = "border-input bg-background px-3.5";
// A long list of answers scrolls inside its own box. The padding keeps the
// focus ring from being clipped.
const SCROLL_LIST_CLASS =
  "-m-1 max-h-[22rem] overflow-y-auto overscroll-contain p-1";

// On a phone the questions sit on the page itself: a box inside the page
// margins only takes width the answers need.
const FLAT_ON_PHONE =
  "max-sm:rounded-none max-sm:border-0 max-sm:bg-transparent max-sm:shadow-none";

const EMPTY_ANSWERS: DraftAnswers = {
  location: "",
  type: "",
  beneficiary: "",
  beneficiaryDetails: "",
  goal: "",
  endDate: "",
  title: "",
  story: "",
};

const subscribeToNothing = () => () => {};

/** The bar at the top: how far through the questions the person is. */
function ProgressBar(
  props: Record<string, unknown>,
  state: { current: number; total: number },
) {
  const percent =
    state.total > 0 ? Math.round((state.current / state.total) * 100) : 0;
  return (
    <div {...props}>
      <div
        aria-hidden="true"
        className="h-1.5 w-full overflow-hidden rounded-full bg-primary/10"
      >
        <div
          className="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
          style={{ width: `${percent}%` }}
        />
      </div>
      <span className="mt-2 block text-sm font-medium text-muted-foreground tabular-nums">
        Question {state.current} of {state.total}
      </span>
    </div>
  );
}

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
    <FormShell className={FLAT_ON_PHONE}>
      <div className="space-y-6 py-2 sm:p-8 lg:p-10">
        <Skeleton className="h-1.5 w-full rounded-full" />
        <Skeleton className="h-4 w-28" />
        <Skeleton className="h-7 w-3/4" />
        <div className="space-y-3">
          <Skeleton className="h-11 w-full rounded-2xl" />
          <Skeleton className="h-11 w-full rounded-2xl" />
          <Skeleton className="h-11 w-full rounded-2xl" />
        </div>
      </div>
    </FormShell>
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
  // The cover photo goes through the checked upload flow: upload, then
  // register, so the server confirms it is a real picture of an allowed size.
  const { upload } = useDocumentUpload();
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

  const coverInputRef = React.useRef<HTMLInputElement>(null);

  const [beneficiaryType, setBeneficiaryType] = React.useState(
    draft?.beneficiary ?? "",
  );
  const [organizationChoice, setOrganizationChoice] = React.useState("");
  const [coverFile, setCoverFile] = React.useState<File | null>(null);
  const [coverPreviewUrl, setCoverPreviewUrl] = React.useState<string | null>(
    null,
  );
  // A chosen photo is made smaller first (see preparePhoto). The count tells a
  // photo chosen a moment ago from one chosen since, so a slow one finishing
  // late can't replace the newer choice.
  const [coverPreparing, setCoverPreparing] = React.useState(false);
  const coverChoice = React.useRef(0);
  const [submitting, setSubmitting] = React.useState(false);
  const [formError, setFormError] = React.useState<string | null>(null);
  // The Terms and Privacy box on the last question. It starts empty each time
  // the form opens, and is asked for again for every fundraiser.
  const [acceptedLegal, setAcceptedLegal] = React.useState(false);
  const [legalError, setLegalError] = React.useState<string | null>(null);
  // The same for raising money for another person: their consent. Empty each
  // time, and not kept with the draft.
  const [confirmedOthersConsent, setConfirmedOthersConsent] =
    React.useState(false);
  const [consentError, setConsentError] = React.useState<string | null>(null);
  // Which question is showing, so the box appears with the last one.
  const [currentItem, setCurrentItem] = React.useState<string>(
    draft ? resumeItem(draft, signedIn) : "location",
  );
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

  // What the form says right now, for the preview and the character counts.
  // It starts from the kept answers and is read again after every change.
  const [answers, setAnswers] = React.useState<DraftAnswers>(() => ({
    ...EMPTY_ANSWERS,
    ...draft,
    endDate: endDateAnswer,
  }));
  // Read a frame later, once the questions have updated which of their boxes
  // are part of the form (a box only counts once something is typed in it).
  const readAnswers = React.useCallback(() => {
    requestAnimationFrame(() => {
      if (formRef.current) {
        setAnswers(answersFromForm(new FormData(formRef.current)));
      }
    });
  }, []);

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

  // Who it is for, as the preview says it (nothing for "Myself").
  const forName =
    beneficiaryType === "SOMEONE_ELSE"
      ? answers.beneficiaryDetails
      : isOrgBeneficiary
        ? (linkedOrganization?.name ?? answers.beneficiaryDetails)
        : "";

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

  async function handleCoverChange(event: React.ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0] ?? null;
    const choice = ++coverChoice.current;

    function clearCover(message?: string) {
      if (message) toast.error(message);
      input.value = ""; // clear the picker so the same file can be retried
      setCoverFile(null);
      setCoverPreviewUrl(null);
    }

    if (!file) {
      setCoverPreparing(false);
      clearCover();
      return;
    }

    const problem = checkChosenPhoto(file, COVER_PHOTO);
    if (problem) {
      setCoverPreparing(false);
      clearCover(problem);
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
      clearCover(
        error instanceof Error ? error.message : "We couldn't use that photo.",
      );
    } finally {
      if (choice === coverChoice.current) setCoverPreparing(false);
    }
  }

  function removeCover() {
    coverChoice.current++; // a photo still being made ready is no longer wanted
    setCoverPreparing(false);
    if (coverInputRef.current) coverInputRef.current.value = "";
    setCoverFile(null);
    setCoverPreviewUrl(null);
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(null);

    if (coverPreparing) {
      // The cover is optional once a draft is resumed, so without this a photo
      // still being made ready would be left out without a word.
      setFormError("Your cover photo is still getting ready. One moment.");
      return;
    }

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

    const needsConsent = needsOthersConsent(parsed.data.beneficiaryType);
    const consentMissing = needsConsent && !confirmedOthersConsent;
    if (!acceptedLegal || consentMissing) {
      if (!acceptedLegal) setLegalError(LEGAL_ACCEPT_REQUIRED_MESSAGE);
      if (consentMissing) setConsentError(OTHERS_CONSENT_REQUIRED_MESSAGE);
      // The consent box is the higher of the two.
      focusFieldElement(
        consentMissing ? "fundraiser-consent" : "fundraiser-legal",
      );
      return;
    }

    setSubmitting(true);
    try {
      let coverImageStorageId: Id<"_storage"> | undefined;

      if (parsed.data.coverImageFile) {
        coverImageStorageId = await upload(parsed.data.coverImageFile);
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
        acceptedLegal: true,
        confirmedOthersConsent: needsConsent ? true : undefined,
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
    <FormShell
      className={FLAT_ON_PHONE}
      preview={
        <FundraiserPreview
          county={isKenyaCounty(answers.location) ? answers.location : ""}
          type={answers.type}
          title={answers.title}
          story={answers.story}
          goal={answers.goal}
          endDate={answers.endDate}
          forName={forName}
          coverUrl={coverPreviewUrl}
          coverNote={
            signedIn
              ? "Your cover photo will show here."
              : "Add your cover photo after you create your account."
          }
        />
      }
    >
      <Questionnaire
        ref={formRef}
        onSubmit={handleSubmit}
        onChange={readAnswers}
        defaultItem={draft ? resumeItem(draft, signedIn) : undefined}
        onItemChange={(item) => {
          setCurrentItem(item);
          showFormTop();
        }}
        className="flex scroll-mt-24 flex-col gap-0 py-2 sm:p-8 lg:p-10"
      >
        <QuestionnaireProgress
          className="w-full min-w-0"
          render={ProgressBar}
        />

        {(!signedIn || resumed) && (
          <p className="mt-4 text-sm text-muted-foreground">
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
                  className={LINK_CLASS}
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
                  className={LINK_CLASS}
                >
                  Sign in
                </Link>
                .
              </>
            )}
          </p>
        )}

        {signedIn && !phoneConfirmed && (
          <div className="mt-4">
            <AuthNotice
              tone="info"
              title="Confirm your phone number to publish"
            >
              We&apos;ll text you a code.{" "}
              <Link
                href={verifyPhoneHref(FORM_PATH)}
                onClick={keepAnswers}
                className={cn(LINK_CLASS, "font-medium text-foreground")}
              >
                Confirm it now
              </Link>{" "}
              and your answers will be kept.
            </AuthNotice>
          </div>
        )}

        {/* The questions share one box of a set minimum height, so the form
            doesn't jump in size on every Next and Previous. The long lists
            (counties, categories) scroll inside their own boxes. */}
        <div className="min-h-[24rem] flex-1 py-6 sm:py-8">
          <QuestionnaireItem name="location" required>
            <QuestionnaireTitle className={TITLE_CLASS}>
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
            <QuestionnaireChoices
              className={cn(SCROLL_LIST_CLASS, "grid-cols-2")}
            >
              {COUNTY_CHOICES.map((choice) => (
                <QuestionnaireChoice
                  key={choice.value}
                  value={choice.value}
                  className={CHOICE_CLASS}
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
            <QuestionnaireTitle className={TITLE_CLASS}>
              What kind of fundraiser is this?
            </QuestionnaireTitle>
            <QuestionnaireDescription>
              Choose the closest category.
            </QuestionnaireDescription>
            <QuestionnaireChoices
              className={cn(SCROLL_LIST_CLASS, "sm:grid-cols-2")}
            >
              {FUNDRAISER_TYPE_CHOICES.map((choice) => (
                <QuestionnaireChoice
                  key={choice.value}
                  value={choice.value}
                  className={CHOICE_CLASS}
                  defaultChecked={draft?.type === choice.value}
                >
                  <span className="font-medium">{choice.label}</span>
                  <span className={CHOICE_NOTE_CLASS}>
                    {choice.description}
                  </span>
                </QuestionnaireChoice>
              ))}
            </QuestionnaireChoices>
            <QuestionnaireError />
          </QuestionnaireItem>

          <QuestionnaireItem name="beneficiary" required>
            <QuestionnaireTitle className={TITLE_CLASS}>
              Who is this fundraiser for?
            </QuestionnaireTitle>
            <QuestionnaireChoices>
              {BENEFICIARY_CHOICES.map((choice) => (
                <QuestionnaireChoice
                  key={choice.value}
                  value={choice.value}
                  className={CHOICE_CLASS}
                  defaultChecked={draft?.beneficiary === choice.value}
                  onChange={() => setBeneficiaryType(choice.value)}
                >
                  <span className="font-medium">{choice.label}</span>
                  <span className={CHOICE_NOTE_CLASS}>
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
            <QuestionnaireTitle className={TITLE_CLASS}>
              Is this on behalf of one of your organizations?
            </QuestionnaireTitle>
            <QuestionnaireDescription>
              It will appear on the organization&apos;s public page.{" "}
              <Link
                href="/organizations/new"
                target="_blank"
                className={LINK_CLASS}
              >
                Create an organization
              </Link>
            </QuestionnaireDescription>
            <QuestionnaireChoices>
              {myOrganizations?.map((organization) => (
                <QuestionnaireChoice
                  key={organization._id}
                  value={organization._id}
                  className={CHOICE_CLASS}
                  onChange={() => setOrganizationChoice(organization._id)}
                >
                  <span className="font-medium">{organization.name}</span>
                  <span className={CHOICE_NOTE_CLASS}>
                    {organization.isVerified ? "Verified · " : ""}
                    {ROLE_LABELS[organization.role] ?? organization.role}
                  </span>
                </QuestionnaireChoice>
              ))}
              <QuestionnaireChoice
                value={OTHER_ORGANIZATION}
                className={CHOICE_CLASS}
                onChange={() => setOrganizationChoice(OTHER_ORGANIZATION)}
              >
                <span className="font-medium">A different organization</span>
                <span className={CHOICE_NOTE_CLASS}>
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
            <QuestionnaireTitle className={TITLE_CLASS}>
              {beneficiaryCopy.title}
            </QuestionnaireTitle>
            <QuestionnaireInput
              aria-label={beneficiaryCopy.title}
              placeholder={beneficiaryCopy.placeholder}
              className={TEXT_INPUT_CLASS}
              defaultValue={draft?.beneficiaryDetails ?? ""}
            />
            <QuestionnaireError />
          </QuestionnaireItem>

          <QuestionnaireItem name="goal" required>
            <QuestionnaireTitle className={TITLE_CLASS}>
              What&apos;s your fundraising goal?
            </QuestionnaireTitle>
            <QuestionnaireDescription>
              Amounts are in Kenyan shillings.
            </QuestionnaireDescription>
            {/* The ready-made amounts sit two across; the box for your own
                amount takes the full width under them. */}
            <QuestionnaireChoices className="grid-cols-2 [&>[data-slot=questionnaire-input-wrapper]]:col-span-2">
              {GOAL_CHOICES.map((choice) => (
                <QuestionnaireChoice
                  key={choice.value}
                  value={choice.value}
                  className={CHOICE_CLASS}
                  defaultChecked={goalAnswer.choice === choice.value}
                >
                  <span className="font-medium">{choice.label}</span>
                </QuestionnaireChoice>
              ))}
              <QuestionnaireInput
                type="number"
                aria-label="Custom goal amount"
                placeholder="Or type your own amount, in KES"
                className={TEXT_INPUT_CLASS}
                defaultValue={goalAnswer.custom}
              />
            </QuestionnaireChoices>
            <QuestionnaireError />
          </QuestionnaireItem>

          <QuestionnaireItem name="endDate" required>
            <QuestionnaireTitle className={TITLE_CLASS}>
              When should it end?
            </QuestionnaireTitle>
            <QuestionnaireDescription>
              Donations stop at the end of this day, Nairobi time. You can move
              it later while the fundraiser is still running, up to a year from
              today.
            </QuestionnaireDescription>
            <QuestionnaireInput
              type="date"
              aria-label="Fundraiser end date"
              className={TEXT_INPUT_CLASS}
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
            <QuestionnaireTitle className={TITLE_CLASS}>
              Add a cover photo
            </QuestionnaireTitle>
            <QuestionnaireDescription>
              A clear photo helps donors trust your fundraiser. A large photo is
              fine: we make it smaller for you.
              {resumed &&
                " You can skip this and add one later, by editing your fundraiser."}
            </QuestionnaireDescription>
            {/* The whole box is the file picker. Once a photo is chosen it
                shows the photo, so the phone (which has no preview panel)
                still sees what it chose. */}
            <label
              className={cn(
                "relative flex aspect-video w-full cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border-2 border-dashed px-6 text-center transition-colors has-[input:focus-visible]:ring-3 has-[input:focus-visible]:ring-ring/50",
                coverPreviewUrl
                  ? "border-transparent"
                  : "border-primary/25 bg-mint hover:border-primary/50",
              )}
            >
              <input
                ref={coverInputRef}
                type="file"
                accept="image/*"
                aria-label="Cover photo"
                className="sr-only"
                onChange={handleCoverChange}
              />
              {coverPreviewUrl ? (
                <>
                  {/* A local picture already in memory: see the preview. */}
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={coverPreviewUrl}
                    alt="Your cover photo"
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
            {coverPreviewUrl && (
              <Button
                type="button"
                variant="ghost"
                className="-mt-2 -ml-2 w-fit text-muted-foreground"
                onClick={removeCover}
              >
                <IconTrash aria-hidden />
                Remove photo
              </Button>
            )}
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
            <QuestionnaireTitle className={TITLE_CLASS}>
              Give your fundraiser a title
            </QuestionnaireTitle>
            <QuestionnaireDescription>
              Short and clear works best.
            </QuestionnaireDescription>
            <QuestionnaireInput
              aria-label="Fundraiser title"
              placeholder="e.g. Help Wanjiru walk again"
              maxLength={40}
              className={TEXT_INPUT_CLASS}
              defaultValue={draft?.title ?? ""}
            />
            <p className="-mt-2 text-right text-xs text-muted-foreground tabular-nums">
              {answers.title.length} of 40 characters
            </p>
            <QuestionnaireError />
          </QuestionnaireItem>

          <QuestionnaireItem name="story" required>
            <QuestionnaireTitle className={TITLE_CLASS}>
              Tell your story
            </QuestionnaireTitle>
            <QuestionnaireDescription>
              Say what happened and how the money will help.
            </QuestionnaireDescription>
            <QuestionnaireInput
              aria-label="Your story"
              placeholder="Share what happened and how the funds will help…"
              // The box is tall enough for a story. (The input's own height
              // and its wide-screen minimum height have to be undone here.)
              className="h-auto min-h-40 border-input bg-background px-3.5 py-3 sm:min-h-40"
              defaultValue={draft?.story ?? ""}
              render={<Textarea />}
            />
            <p
              className={cn(
                "-mt-2 text-xs tabular-nums",
                answers.story.length >= MIN_STORY_LENGTH
                  ? "text-primary"
                  : "text-muted-foreground",
              )}
            >
              {answers.story.length >= MIN_STORY_LENGTH
                ? `${answers.story.length} characters`
                : `${MIN_STORY_LENGTH - answers.story.length} more characters needed`}
            </p>
            <QuestionnaireError />
          </QuestionnaireItem>
        </div>

        {/* Only once signed in: a visitor agrees on the sign-up page, and then
            comes back here. */}
        {signedIn &&
          currentItem === "story" &&
          needsOthersConsent(beneficiaryType) && (
            <OthersConsentBox
              id="fundraiser-consent"
              className="mb-4"
              checked={confirmedOthersConsent}
              onCheckedChange={(checked) => {
                setConfirmedOthersConsent(checked);
                if (checked) setConsentError(null);
              }}
              error={consentError}
            />
          )}

        {signedIn && currentItem === "story" && (
          <LegalAgreementBox
            id="fundraiser-legal"
            className="mb-4"
            checked={acceptedLegal}
            onCheckedChange={(checked) => {
              setAcceptedLegal(checked);
              if (checked) setLegalError(null);
            }}
            error={legalError}
          />
        )}

        {formError && (
          <div className="mb-4">
            <AuthNotice>{formError}</AuthNotice>
          </div>
        )}

        {/* On a phone the buttons stay at the foot of the screen, so a tall
            question (a long list, the story) never leaves "Next" below the
            fold. Wider screens keep them in the flow. */}
        <QuestionnaireActions className="sticky bottom-0 z-20 -mx-4 w-auto flex flex-wrap items-center justify-end gap-2 border-t bg-background px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:static sm:z-auto sm:mx-0 sm:w-full sm:border-t-0 sm:bg-transparent sm:p-0">
          {/* On a phone "Previous" is just its arrow and the main button
              fills the row, or the line under it when it won't fit beside
              "Previous" (a narrow screen and "Create account and publish"). */}
          <QuestionnairePrevious className="h-11 mr-auto px-4">
            <IconArrowLeft aria-hidden />
            <span className="sr-only sm:not-sr-only">Previous</span>
          </QuestionnairePrevious>
          <QuestionnaireSkip className="h-11 px-4" />
          <QuestionnaireNext className="h-11 grow px-4 sm:grow-0 sm:px-6">
            Next
            <IconArrowRight aria-hidden />
          </QuestionnaireNext>
          <QuestionnaireSubmit
            disabled={submitting || coverPreparing}
            className="h-11 grow px-4 sm:grow-0 sm:px-6"
          >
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
    </FormShell>
  );
}
