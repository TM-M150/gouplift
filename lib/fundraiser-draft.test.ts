import { describe, expect, it } from "vitest";
import {
  DRAFT_MAX_AGE_MS,
  DRAFT_STORAGE_KEY,
  answersFromForm,
  clearDraft,
  draftStorage,
  hasAnswers,
  loadDraft,
  parseDraft,
  resumeItem,
  saveDraft,
  splitAnswer,
  type DraftAnswers,
  type DraftStorage,
} from "./fundraiser-draft";

// The answers a signed-out visitor gives are kept on their device while they
// create an account. These are the rules for keeping them: what is kept, for
// how long, what is trusted when it is read back, and where the form reopens.

const NOW = Date.parse("2026-12-05T13:00:00Z");

const FULL: DraftAnswers = {
  location: "Nairobi",
  type: "MEDICAL",
  beneficiary: "SOMEONE_ELSE",
  beneficiaryDetails: "Grace Atieno",
  goal: "100000",
  endDate: "2027-01-31",
  title: "Help Grace walk again",
  story: "Grace was hurt in an accident in October and needs surgery. ".repeat(
    2,
  ),
};

const EMPTY: DraftAnswers = {
  location: "",
  type: "",
  beneficiary: "",
  beneficiaryDetails: "",
  goal: "",
  endDate: "",
  title: "",
  story: "",
};

function fakeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  const storage: DraftStorage & { data: Map<string, string> } = {
    data,
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => {
      data.set(key, value);
    },
    removeItem: (key) => {
      data.delete(key);
    },
  };
  return storage;
}

describe("keeping and reading back the answers", () => {
  it("returns what was saved", () => {
    const storage = fakeStorage();
    expect(saveDraft(storage, FULL, NOW)).toBe(true);
    expect(loadDraft(storage, NOW + 60_000)).toEqual(FULL);
  });

  it("keeps a half-finished form too", () => {
    const storage = fakeStorage();
    const partial = { ...EMPTY, location: "Kisumu", type: "EDUCATION" };
    expect(saveDraft(storage, partial, NOW)).toBe(true);
    expect(loadDraft(storage, NOW)).toEqual(partial);
  });

  it("keeps nothing when nothing was answered, and removes an older draft", () => {
    const storage = fakeStorage();
    saveDraft(storage, FULL, NOW);
    // Only the suggested end date: not an answer.
    expect(saveDraft(storage, { ...EMPTY, endDate: "2027-03-01" }, NOW)).toBe(
      false,
    );
    expect(storage.data.size).toBe(0);
  });

  it("forgets it after a week", () => {
    const storage = fakeStorage();
    saveDraft(storage, FULL, NOW);
    expect(loadDraft(storage, NOW + DRAFT_MAX_AGE_MS)).toEqual(FULL);
    expect(loadDraft(storage, NOW + DRAFT_MAX_AGE_MS + 1)).toBeNull();
  });

  it("ignores a draft dated in the future (the clock was wrong)", () => {
    const storage = fakeStorage();
    saveDraft(storage, FULL, NOW + 3 * 86_400_000);
    expect(loadDraft(storage, NOW)).toBeNull();
  });

  it("is removed by clearDraft", () => {
    const storage = fakeStorage();
    saveDraft(storage, FULL, NOW);
    clearDraft(storage);
    expect(loadDraft(storage, NOW)).toBeNull();
    expect(storage.data.has(DRAFT_STORAGE_KEY)).toBe(false);
  });

  it("never keeps the photo, or anything the form doesn't ask", () => {
    const storage = fakeStorage();
    const form = new FormData();
    for (const [key, value] of Object.entries(FULL)) form.set(key, value);
    form.set("coverPhoto", "cover.jpg");
    form.set("password", "hunter2");
    const answers = answersFromForm(form);
    saveDraft(storage, answers, NOW);
    const text = storage.data.get(DRAFT_STORAGE_KEY)!;
    expect(text).not.toContain("cover.jpg");
    expect(text).not.toContain("hunter2");
    expect(Object.keys(answers).sort()).toEqual(Object.keys(FULL).sort());
  });
});

describe("what is trusted when reading it back", () => {
  const stored = (value: unknown) => JSON.stringify(value);

  it("rejects text that isn't JSON, or isn't an object of ours", () => {
    for (const raw of [
      "",
      "not json",
      "null",
      "[]",
      "42",
      stored({}),
      stored({ savedAt: NOW }),
      stored({ answers: FULL }),
      stored({ savedAt: "yesterday", answers: FULL }),
    ]) {
      expect(parseDraft(raw, NOW)).toBeNull();
    }
    expect(parseDraft(null, NOW)).toBeNull();
    expect(parseDraft(undefined, NOW)).toBeNull();
  });

  it("rejects fields that are the wrong kind or too long", () => {
    expect(
      parseDraft(stored({ savedAt: NOW, answers: { ...FULL, goal: 5 } }), NOW),
    ).toBeNull();
    expect(
      parseDraft(
        stored({ savedAt: NOW, answers: { ...FULL, title: "x".repeat(41) } }),
        NOW,
      ),
    ).toBeNull();
    expect(
      parseDraft(
        stored({
          savedAt: NOW,
          answers: { ...FULL, story: "x".repeat(20_001) },
        }),
        NOW,
      ),
    ).toBeNull();
  });

  it("drops fields it doesn't know about", () => {
    const answers = parseDraft(
      stored({ savedAt: NOW, answers: { ...FULL, isAdmin: true } }),
      NOW,
    );
    expect(answers).toEqual(FULL);
    expect(answers).not.toHaveProperty("isAdmin");
  });

  it("ignores a saved draft with no answers in it", () => {
    expect(
      parseDraft(stored({ savedAt: NOW, answers: EMPTY }), NOW),
    ).toBeNull();
  });
});

describe("when storage doesn't work", () => {
  const broken: DraftStorage = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("full");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  };

  it("says it couldn't keep the answers, and never throws", () => {
    expect(saveDraft(broken, FULL, NOW)).toBe(false);
    expect(loadDraft(broken, NOW)).toBeNull();
    expect(() => clearDraft(broken)).not.toThrow();
  });

  it("copes with there being no storage at all", () => {
    expect(saveDraft(null, FULL, NOW)).toBe(false);
    expect(loadDraft(null, NOW)).toBeNull();
    expect(() => clearDraft(null)).not.toThrow();
    // No window here (this runs outside a browser).
    expect(draftStorage()).toBeNull();
  });
});

describe("answersFromForm", () => {
  it("trims, and treats a field that wasn't answered as empty", () => {
    const form = new FormData();
    form.set("location", "  Nairobi ");
    form.set("title", " Help Grace ");
    expect(answersFromForm(form)).toEqual({
      ...EMPTY,
      location: "Nairobi",
      title: "Help Grace",
    });
  });
});

describe("hasAnswers", () => {
  it("is false for nothing, or just a suggested end date", () => {
    expect(hasAnswers(EMPTY)).toBe(false);
    expect(hasAnswers({ ...EMPTY, endDate: "2027-01-01" })).toBe(false);
    expect(hasAnswers({ ...EMPTY, story: "x" })).toBe(true);
  });
});

describe("splitAnswer", () => {
  const choices = [{ value: "Nairobi" }, { value: "Mombasa" }];

  it("recognises a ready-made choice", () => {
    expect(splitAnswer("Mombasa", choices)).toEqual({
      choice: "Mombasa",
      custom: "",
    });
  });

  it("treats anything else as typed in", () => {
    expect(splitAnswer("Turkana", choices)).toEqual({
      choice: undefined,
      custom: "Turkana",
    });
    // Exact match only: "nairobi" was typed, not chosen.
    expect(splitAnswer("nairobi", choices)).toEqual({
      choice: undefined,
      custom: "nairobi",
    });
  });
});

describe("resumeItem: where the form reopens", () => {
  it("is the first question left open", () => {
    expect(resumeItem(EMPTY, false)).toBe("location");
    expect(resumeItem({ ...EMPTY, location: "Nairobi" }, false)).toBe("type");
    expect(
      resumeItem({ ...EMPTY, location: "Nairobi", type: "MEDICAL" }, false),
    ).toBe("beneficiary");
    const upToBeneficiary = {
      ...EMPTY,
      location: "Nairobi",
      type: "MEDICAL",
      beneficiary: "SOMEONE_ELSE",
    };
    expect(resumeItem(upToBeneficiary, false)).toBe("beneficiaryDetails");
    expect(
      resumeItem({ ...upToBeneficiary, beneficiaryDetails: "Grace" }, false),
    ).toBe("goal");
    expect(
      resumeItem(
        { ...upToBeneficiary, beneficiaryDetails: "Grace", goal: "50000" },
        false,
      ),
    ).toBe("endDate");
  });

  it("asks for the county again when the saved place isn't one", () => {
    // From before the form offered only counties, people could type any place.
    const typed = { ...FULL, location: "Kilimani" };
    expect(resumeItem(typed, false)).toBe("location");
    expect(resumeItem(typed, true)).toBe("location");
    expect(resumeItem({ ...FULL, location: "nairobi" }, false)).toBe(
      "location",
    );
  });

  it("doesn't ask who it is for when it is for themselves", () => {
    const self = {
      ...EMPTY,
      location: "Nairobi",
      type: "MEDICAL",
      beneficiary: "SELF",
    };
    expect(resumeItem(self, false)).toBe("goal");
  });

  it("goes to the last question for a signed-out visitor who answered them all", () => {
    expect(resumeItem(FULL, false)).toBe("story");
    expect(resumeItem({ ...FULL, story: "" }, false)).toBe("story");
    expect(resumeItem({ ...FULL, title: "", story: "" }, false)).toBe("title");
  });

  it("goes to the photo question once signed in, with everything else filled in", () => {
    expect(resumeItem(FULL, true)).toBe("coverPhoto");
    expect(resumeItem({ ...FULL, story: "" }, true)).toBe("coverPhoto");
    // Still earlier questions first, if they were left open.
    expect(resumeItem({ ...FULL, goal: "" }, true)).toBe("goal");
  });
});
