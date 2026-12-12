// Letting go of phone numbers nobody has confirmed.
//
// Until now a number typed at sign-up was saved as it was typed, and nobody
// ever proved it was theirs. From now on a number is saved only once its code
// has been checked. The numbers saved before that are in the way: two people
// can't hold the same number, so a number someone typed at sign-up, theirs or
// not, would stop its real owner from confirming it. Signing in by phone
// already ignores them.
//
// So every number that isn't confirmed is cleared, and its owner confirms it
// again from the confirm-your-number screen. A number that is confirmed is
// never touched. Only account ids are kept in results and logs, never numbers.

export interface NumberHolder {
  /** The sign-in account's id (better-auth's). */
  authUserId: string;
  /** Whether its owner has confirmed the number with a code. */
  confirmed: boolean;
}

export interface ReleaseSummary {
  /** False for a dry run, which changes nothing. */
  applied: boolean;
  /** Accounts that have a number saved. */
  checked: number;
  /** Numbers already confirmed: left alone. */
  confirmed: number;
  /** Numbers to clear. */
  toRelease: number;
  /** Numbers cleared (always 0 for a dry run). */
  released: number;
  /** Account ids that couldn't be cleared. */
  failed: string[];
}

export interface ReleaseDeps {
  /** Every account that has a number saved. */
  listHolders(): Promise<NumberHolder[]>;
  /** Clears one account's number and marks it not confirmed. */
  release(authUserId: string): Promise<void>;
}

/**
 * Counts what would be cleared and, when asked, clears it. One account failing
 * doesn't stop the rest, and running it again picks up what is left.
 */
export async function runPhoneRelease(
  deps: ReleaseDeps,
  options: { apply: boolean },
): Promise<ReleaseSummary> {
  const holders = await deps.listHolders();
  const confirmed = holders.filter((holder) => holder.confirmed).length;
  const toRelease = holders.filter((holder) => !holder.confirmed);

  const failed: string[] = [];
  let released = 0;
  if (options.apply) {
    for (const { authUserId } of toRelease) {
      try {
        await deps.release(authUserId);
        released += 1;
      } catch {
        failed.push(authUserId);
      }
    }
  }

  return {
    applied: options.apply,
    checked: holders.length,
    confirmed,
    toRelease: toRelease.length,
    released,
    failed,
  };
}

/** The part of better-auth's storage that reading an account needs. */
export interface AccountReader {
  findUserById(id: string): Promise<unknown>;
}

/** The part of better-auth's storage that clearing a number needs. */
export interface AccountWriter {
  update(args: {
    model: "user";
    where: Array<{ field: "id"; value: string }>;
    update: { phoneNumber: null; phoneNumberVerified: false };
  }): Promise<unknown>;
}

/**
 * Whether an account has a number saved, and whether it is confirmed. The phone
 * plugin's two fields aren't in better-auth's base user type, so they are read
 * from what comes back. An account that can't be found has no number.
 */
export async function readHolder(
  reader: AccountReader,
  authUserId: string,
): Promise<NumberHolder | null> {
  const user = (await reader.findUserById(authUserId)) as {
    phoneNumber?: string | null;
    phoneNumberVerified?: boolean | null;
  } | null;
  if (!user?.phoneNumber) return null;
  return { authUserId, confirmed: user.phoneNumberVerified === true };
}

/**
 * Clears one account's number and marks it not confirmed. Written straight to
 * better-auth's storage rather than through an account update: the rule that
 * an account's number can't be blanked is for people changing their own
 * details, and this is the one thing that has to blank it. The storage's own
 * triggers still run, so the copy of the number on the profile is cleared too.
 */
export async function releaseNumber(
  writer: AccountWriter,
  authUserId: string,
): Promise<void> {
  await writer.update({
    model: "user",
    where: [{ field: "id", value: authUserId }],
    update: { phoneNumber: null, phoneNumberVerified: false },
  });
}
