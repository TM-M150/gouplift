import { z } from "zod";
import { isKenyaCounty } from "@gouplift/shared/constants/kenya-counties";

// A visitor who isn't signed in can fill in the fundraiser form; their answers
// are kept in their own browser while they create an account, then put back so
// they can publish. Kept here, apart from the form, so the rules can be tested
// without a browser.
//
//  * The answers stay on the person's device. Nothing is sent to the server
//    until they are signed in and publish.
//  * The photo is not kept: a file can't be held across the trip reliably, and
//    uploading one needs an account.
//  * A draft lives for a week and is removed once the fundraiser is published,
//    because it holds the person's story and a device may be shared.
//  * Whatever is read back is checked: it is only ever used to fill in the
//    form's own fields, but storage can hold anything.

export const DRAFT_STORAGE_KEY = "gouplift:fundraiser-draft";

/** Where sign-up and sign-in send people back to. */
export const FORM_PATH = "/fundraiser-form";

export const DRAFT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

// What the form holds, as the text in its fields, so it can be put back as it
// was. The limits are the form's own (title 40, story 20,000).
const answersSchema = z.object({
  location: z.string().max(120),
  type: z.string().max(40),
  beneficiary: z.string().max(20),
  beneficiaryDetails: z.string().max(120),
  goal: z.string().max(20),
  endDate: z.string().max(10),
  title: z.string().max(40),
  story: z.string().max(20000),
});

export type DraftAnswers = z.infer<typeof answersSchema>;

const envelopeSchema = z.object({
  savedAt: z.number(),
  answers: answersSchema,
});

const FIELDS = Object.keys(answersSchema.shape) as Array<keyof DraftAnswers>;

/** The parts of localStorage the draft uses, so a test can stand one in. */
export type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * The browser's storage, or null where there is none or it is blocked (a
 * private window, or a browser set to keep nothing). Reading it can throw.
 */
export function draftStorage(): DraftStorage | null {
  try {
    return typeof window === "undefined" ? null : (window.localStorage ?? null);
  } catch {
    return null;
  }
}

/** What the form currently says, from its fields. */
export function answersFromForm(data: FormData): DraftAnswers {
  const read = (name: string) => String(data.get(name) ?? "").trim();
  return Object.fromEntries(
    FIELDS.map((field) => [field, read(field)]),
  ) as DraftAnswers;
}

/**
 * Whether there is anything worth keeping. The end date comes with a
 * suggestion already in it, so it doesn't count as an answer.
 */
export function hasAnswers(answers: DraftAnswers): boolean {
  return FIELDS.some((field) => field !== "endDate" && answers[field] !== "");
}

/** Keeps the answers. False when there was nothing to keep or no way to keep it. */
export function saveDraft(
  storage: DraftStorage | null,
  answers: DraftAnswers,
  now: number,
): boolean {
  if (!storage) return false;
  if (!hasAnswers(answers)) {
    clearDraft(storage);
    return false;
  }
  try {
    storage.setItem(
      DRAFT_STORAGE_KEY,
      JSON.stringify({ savedAt: now, answers }),
    );
    return true;
  } catch {
    // Full, or refused.
    return false;
  }
}

/**
 * The answers in what was read from storage, or null if there are none, they
 * are older than a week, or they aren't what this form wrote.
 */
export function parseDraft(
  raw: string | null | undefined,
  now: number,
): DraftAnswers | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  const parsed = envelopeSchema.safeParse(value);
  if (!parsed.success) return null;
  const age = now - parsed.data.savedAt;
  // A date in the future means the clock was wrong when it was saved.
  if (age > DRAFT_MAX_AGE_MS || age < -60_000) return null;
  return hasAnswers(parsed.data.answers) ? parsed.data.answers : null;
}

/** The text as it is stored, or null. Never throws. */
export function readRawDraft(storage: DraftStorage | null): string | null {
  try {
    return storage?.getItem(DRAFT_STORAGE_KEY) ?? null;
  } catch {
    return null;
  }
}

export function loadDraft(
  storage: DraftStorage | null,
  now: number,
): DraftAnswers | null {
  return parseDraft(readRawDraft(storage), now);
}

export function clearDraft(storage: DraftStorage | null): void {
  try {
    storage?.removeItem(DRAFT_STORAGE_KEY);
  } catch {
    // Nothing to do: there was nothing it could remove.
  }
}

/**
 * Whether an answer was one of the form's ready-made choices, or typed into
 * the "other" box beside them.
 */
export function splitAnswer(
  value: string,
  choices: ReadonlyArray<{ value: string }>,
): { choice: string | undefined; custom: string } {
  const choice = choices.find((candidate) => candidate.value === value)?.value;
  return { choice, custom: choice === undefined ? value : "" };
}

export type FormItem =
  | "location"
  | "type"
  | "beneficiary"
  | "beneficiaryDetails"
  | "goal"
  | "endDate"
  | "coverPhoto"
  | "title"
  | "story";

/**
 * The question to open at: the first one the saved answers leave open. Someone
 * who is signed in has the photo question too (signed out, it isn't asked: an
 * upload needs an account), and it comes next, so they can add one before the
 * title and story, which are already filled in.
 */
export function resumeItem(answers: DraftAnswers, signedIn: boolean): FormItem {
  // A place typed in before the form offered only counties is asked again.
  if (!isKenyaCounty(answers.location)) return "location";
  if (!answers.type) return "type";
  if (!answers.beneficiary) return "beneficiary";
  if (answers.beneficiary !== "SELF" && !answers.beneficiaryDetails) {
    return "beneficiaryDetails";
  }
  if (!answers.goal) return "goal";
  if (!answers.endDate) return "endDate";
  if (signedIn) return "coverPhoto";
  return answers.title ? "story" : "title";
}
