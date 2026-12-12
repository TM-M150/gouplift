"use client";

import * as React from "react";

import { draftStorage, parseDraft, readRawDraft } from "@/lib/fundraiser-draft";

const subscribeToNothing = () => () => {};

/**
 * Whether this browser is holding answers for the fundraiser form, so the
 * sign-up and sign-in pages can say they are waiting. False until the page is
 * in the browser, where storage can be read.
 */
export function useKeptFundraiserDraft(): boolean {
  return React.useSyncExternalStore(
    subscribeToNothing,
    () => parseDraft(readRawDraft(draftStorage()), Date.now()) !== null,
    () => false,
  );
}
