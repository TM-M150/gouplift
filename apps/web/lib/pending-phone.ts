// The number someone typed at sign-up, held for the next page (the one that
// asks for the code) so they don't type it twice, along with when its code was
// sent. It lives in the tab's session storage only: never in an address, never
// sent anywhere but to be texted. Storage can be missing or blocked, so every
// use is allowed to fail and the page simply asks for the number.

const KEY = "gouplift:pending-phone";

export interface PendingPhone {
  phoneNumber: string;
  /** When its code was sent, as a timestamp; null if none was. */
  sentAt: number | null;
}

/**
 * Keeps a number for the next page. `codeSent` says a code was just texted to
 * it, so that page can start on the step that asks for it.
 */
export function rememberPendingPhone(
  phoneNumber: string,
  codeSent: boolean,
): void {
  const pending: PendingPhone = {
    phoneNumber,
    sentAt: codeSent ? Date.now() : null,
  };
  try {
    window.sessionStorage.setItem(KEY, JSON.stringify(pending));
  } catch {
    // Storage is blocked or full. The page will ask for the number.
  }
}

/** Reads what was kept, ignoring anything that isn't the shape it was saved in. */
export function parsePendingPhone(raw: string | null): PendingPhone | null {
  if (!raw) return null;
  try {
    const value = JSON.parse(raw) as Partial<PendingPhone> | null;
    if (!value || typeof value.phoneNumber !== "string") return null;
    const sentAt =
      typeof value.sentAt === "number" && Number.isFinite(value.sentAt)
        ? value.sentAt
        : null;
    return { phoneNumber: value.phoneNumber, sentAt };
  } catch {
    return null;
  }
}

export function readPendingPhone(): PendingPhone | null {
  try {
    return parsePendingPhone(window.sessionStorage.getItem(KEY));
  } catch {
    return null;
  }
}

export function forgetPendingPhone(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // Nothing to forget.
  }
}
