// @vitest-environment node
import { describe, expect, it } from "vitest";
import {
  readHolder,
  releaseNumber,
  runPhoneRelease,
  type NumberHolder,
} from "./lib/phoneRelease";
import { PHONE_TAKEN_MESSAGE } from "./lib/kenyanPhone";
import {
  askForCode,
  checkCode,
  makeAuth,
  signInByPhone,
  signUp,
  signedUp,
  signedUpAndConfirmed,
  storedNumbers,
} from "./phone.fixtures";

// Numbers saved before they had to be confirmed are cleared, so a number typed
// by the wrong person can't stop its real owner from confirming it.

function deps(holders: NumberHolder[], failing: string[] = []) {
  const released: string[] = [];
  return {
    released,
    deps: {
      listHolders: async () => holders,
      release: async (id: string) => {
        if (failing.includes(id)) throw new Error("storage down");
        released.push(id);
      },
    },
  };
}

const HOLDERS: NumberHolder[] = [
  { authUserId: "old-1", confirmed: false },
  { authUserId: "old-2", confirmed: false },
  { authUserId: "new-1", confirmed: true },
];

describe("working out what to clear", () => {
  it("changes nothing on a dry run, and says what it would do", async () => {
    const { deps: d, released } = deps(HOLDERS);
    const summary = await runPhoneRelease(d, { apply: false });
    expect(summary).toEqual({
      applied: false,
      checked: 3,
      confirmed: 1,
      toRelease: 2,
      released: 0,
      failed: [],
    });
    expect(released).toEqual([]);
  });

  it("clears the numbers nobody confirmed and leaves the confirmed ones", async () => {
    const { deps: d, released } = deps(HOLDERS);
    const summary = await runPhoneRelease(d, { apply: true });
    expect(released).toEqual(["old-1", "old-2"]);
    expect(summary).toMatchObject({ applied: true, toRelease: 2, released: 2 });
  });

  it("goes on past an account that can't be cleared, and reports it", async () => {
    const { deps: d, released } = deps(HOLDERS, ["old-1"]);
    const summary = await runPhoneRelease(d, { apply: true });
    expect(released).toEqual(["old-2"]);
    expect(summary).toMatchObject({ released: 1, failed: ["old-1"] });
  });

  it("has nothing to do when every number is confirmed, or there are none", async () => {
    for (const holders of [[], [{ authUserId: "a", confirmed: true }]]) {
      const { deps: d, released } = deps(holders);
      const summary = await runPhoneRelease(d, { apply: true });
      expect(released).toEqual([]);
      expect(summary).toMatchObject({ toRelease: 0, released: 0, failed: [] });
    }
  });

  it("reports account ids only, never a number", async () => {
    const { deps: d } = deps(HOLDERS, ["old-1"]);
    const summary = await runPhoneRelease(d, { apply: true });
    expect(JSON.stringify(summary)).not.toMatch(/\+?254|07\d{8}/);
  });
});

describe("against the real sign-in code", () => {
  /** An account saved the way every account was before numbers were confirmed. */
  async function legacyAccount(
    world: ReturnType<typeof makeAuth>,
    phone: string,
  ) {
    const made = await signUp(world.auth);
    const row = world.db.user.find((user) => user.id === made.json!.user!.id)!;
    row.phoneNumber = phone;
    row.phoneNumberVerified = false;
    return { cookie: made.cookie, id: row.id as string };
  }

  async function release(world: ReturnType<typeof makeAuth>, apply = true) {
    const { internalAdapter, adapter } = await world.auth.$context;
    return runPhoneRelease(
      {
        listHolders: async () => {
          const found: NumberHolder[] = [];
          for (const row of world.db.user) {
            const holder = await readHolder(internalAdapter, row.id as string);
            if (holder) found.push(holder);
          }
          return found;
        },
        release: (id) => releaseNumber(adapter, id),
      },
      { apply },
    );
  }

  it("frees a number someone else typed, so its real owner can confirm it", async () => {
    const world = makeAuth();
    // Someone typed a number at sign-up. It was never theirs to prove.
    await legacyAccount(world, "+254712345678");
    // Its real owner can't confirm it while that account holds it.
    const owner = await signedUp(world);
    const blocked = await askForCode(world.auth, "0712 345 678", owner.cookie);
    expect(blocked.status).toBe(400);
    expect(blocked.json?.message).toBe(PHONE_TAKEN_MESSAGE);

    const summary = await release(world);
    expect(summary).toMatchObject({
      checked: 1,
      confirmed: 0,
      released: 1,
      failed: [],
    });
    expect(storedNumbers(world.db)).toEqual([null, null]);
    expect(world.db.user[0].phoneNumberVerified).toBe(false);

    world.clock.now += 61_000;
    const asked = await askForCode(world.auth, "0712 345 678", owner.cookie);
    expect(asked.status).toBe(200);
    const code = world.texts[world.texts.length - 1].code;
    expect(
      (await checkCode(world.auth, "0712 345 678", code, owner.cookie)).status,
    ).toBe(200);
    expect(storedNumbers(world.db)).toEqual([null, "+254712345678"]);
  });

  it("leaves a confirmed number exactly as it was", async () => {
    const world = makeAuth();
    await signedUpAndConfirmed(world, "0722 000 111");
    await legacyAccount(world, "+254712345678");

    const summary = await release(world);
    expect(summary).toMatchObject({ checked: 2, confirmed: 1, released: 1 });
    expect(storedNumbers(world.db)).toEqual(["+254722000111", null]);
    expect(world.db.user[0].phoneNumberVerified).toBe(true);
    expect((await signInByPhone(world.auth, "0722000111")).status).toBe(200);
  });

  it("clears numbers that aren't Kenyan or aren't tidy, too", async () => {
    const world = makeAuth();
    await legacyAccount(world, "+14155550123");
    await legacyAccount(world, "0712 345 678");
    const summary = await release(world);
    expect(summary).toMatchObject({ checked: 2, released: 2 });
    expect(storedNumbers(world.db)).toEqual([null, null]);
  });

  it("changes nothing on a dry run", async () => {
    const world = makeAuth();
    await legacyAccount(world, "+254712345678");
    const summary = await release(world, false);
    expect(summary).toMatchObject({
      applied: false,
      toRelease: 1,
      released: 0,
    });
    expect(storedNumbers(world.db)).toEqual(["+254712345678"]);
  });

  it("can be run again with nothing left to do", async () => {
    const world = makeAuth();
    await legacyAccount(world, "+254712345678");
    await release(world);
    const again = await release(world);
    expect(again).toMatchObject({ checked: 0, toRelease: 0, released: 0 });
  });

  it("doesn't count an account that has no number", async () => {
    const world = makeAuth();
    await signUp(world.auth);
    expect(await release(world)).toMatchObject({ checked: 0 });
  });
});
