import { googleLinkingOptions } from "./googleAutoLink";
import { kenyanPhoneRules } from "./kenyanPhone";
import {
  createPhoneVerification,
  type PhoneVerificationDeps,
} from "./phoneVerification";

// Google linking and the phone number rules both use better-auth's hook slots.
// Spreading both into the settings would let whichever came second silently
// replace the first, so they are joined here. The real sign-in setup and its
// tests both use this, so they can't drift apart.
//
// The phone plugin comes back with the rules because the rules are written
// around it (see phoneVerification.ts): it is added to `plugins` by the caller.
export function createSignInRules(deps: PhoneVerificationDeps) {
  const phone = createPhoneVerification(deps);
  return {
    options: {
      ...googleLinkingOptions,
      databaseHooks: {
        ...googleLinkingOptions.databaseHooks,
        ...kenyanPhoneRules.databaseHooks,
      },
      hooks: {
        ...googleLinkingOptions.hooks,
        before: phone.beforeRequest,
      },
    },
    phonePlugin: phone.plugin,
  };
}
