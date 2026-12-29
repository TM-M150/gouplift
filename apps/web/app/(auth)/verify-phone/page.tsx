"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import {
  AuthHeading,
  SubmitButton,
} from "@/components/web/auth/auth-form-parts";
import { useSecondsLeft } from "@/components/web/auth/use-seconds-left";
import { authClient } from "@/lib/auth-client";
import {
  KENYAN_MOBILE_MESSAGE,
  codeFailureMessage,
  PHONE_CODE_LENGTH,
  PHONE_CODE_MINUTES,
  PHONE_RESEND_SECONDS,
  formatKenyanMobile,
  normalizeKenyanMobile,
} from "@gouplift/shared/phone";
import { afterConfirmationPath } from "@gouplift/shared/verify-phone";
import {
  forgetPendingPhone,
  readPendingPhone,
  rememberPendingPhone,
} from "@/lib/pending-phone";
import { signInHref } from "@gouplift/shared/safe-redirect";

const RESEND_MS = PHONE_RESEND_SECONDS * 1000;
const CODE_LIFETIME_MS = PHONE_CODE_MINUTES * 60 * 1000;

/**
 * The number typed at sign-up and the code sent for it, if the browser kept
 * them. Read once, when the page first opens; on the server there is nothing.
 */
function startingPoint(): {
  phone: string;
  sentTo: string | null;
  resendAt: number;
} {
  const pending = readPendingPhone();
  const normalized = pending && normalizeKenyanMobile(pending.phoneNumber);
  if (!pending || !normalized) return { phone: "", sentTo: null, resendAt: 0 };
  const phone = formatKenyanMobile(normalized);
  const fresh =
    pending.sentAt !== null && Date.now() - pending.sentAt < CODE_LIFETIME_MS;
  return fresh
    ? { phone, sentTo: normalized, resendAt: pending.sentAt! + RESEND_MS }
    : { phone, sentTo: null, resendAt: 0 };
}

/** When a new code may be asked for, counting from now. */
const nextResendAt = () => Date.now() + RESEND_MS;

function VerifyPhoneForm() {
  const router = useRouter();
  const requestedNext = useSearchParams().get("next");
  const next = afterConfirmationPath(requestedNext);
  const { data: session, isPending } = authClient.useSession();
  const user = session?.user;
  const confirmed = user?.phoneNumberVerified === true;

  // The number typed so far, and the one a code has been sent to (the code step
  // shows once there is one). They start from what sign-up kept, if anything.
  const [start] = useState(startingPoint);
  const [phone, setPhone] = useState(start.phone);
  const [sentTo, setSentTo] = useState<string | null>(start.sentTo);
  const [resendAt, setResendAt] = useState(start.resendAt);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"send" | "check" | null>(null);
  const [done, setDone] = useState(false);
  const secondsLeft = useSecondsLeft(resendAt);

  // A problem with the box on screen is shown under it, and the cursor goes
  // back to it. That happens in an effect, after the render that shows the
  // message and turns the box back on, so it works after a wait too (a box
  // that is disabled while the code is being checked can't take the cursor).
  const phoneRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const [focusTick, setFocusTick] = useState(0);
  useEffect(() => {
    if (focusTick === 0) return;
    (sentTo === null ? phoneRef : codeRef).current?.focus();
  }, [focusTick, sentTo]);
  function showError(message: string) {
    setError(message);
    setFocusTick((tick) => tick + 1);
  }

  // Signed out: there is nobody to confirm a number for. (Not when they just
  // chose to sign out here: that goes to the home page.)
  const signingOut = useRef(false);
  useEffect(() => {
    if (!isPending && !user && !signingOut.current) {
      router.replace(signInHref(requestedNext));
    }
  }, [isPending, user, requestedNext, router]);

  // Confirmed (just now, or already): on to where they were going.
  useEffect(() => {
    if (confirmed) {
      forgetPendingPhone();
      router.replace(next);
    }
  }, [confirmed, next, router]);

  // After a code is accepted, the session takes a moment to say so. If it never
  // does, load the page they wanted, which asks the server afresh.
  useEffect(() => {
    if (!done) return;
    const id = setTimeout(() => window.location.assign(next), 5000);
    return () => clearTimeout(id);
  }, [done, next]);

  async function sendCode(to: string) {
    setError(null);
    setBusy("send");
    try {
      const { error: failure } = await authClient.phoneNumber.sendOtp({
        phoneNumber: to,
      });
      if (failure) {
        showError(
          failure.message ||
            "We couldn't send the code. Please try again in a few minutes.",
        );
        return;
      }
      rememberPendingPhone(to, true);
      setSentTo(to);
      setCode("");
      setResendAt(nextResendAt());
      // A new code was asked for from the code step: back to the box for it.
      setFocusTick((tick) => tick + 1);
      toast.success("Code sent", {
        description: `We texted a ${PHONE_CODE_LENGTH}-digit code to ${formatKenyanMobile(to)}.`,
      });
    } catch {
      showError(
        "We couldn't send the code. Check your connection and try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function onSendCode(event: React.FormEvent) {
    event.preventDefault();
    const normalized = normalizeKenyanMobile(phone);
    if (!normalized) {
      showError(KENYAN_MOBILE_MESSAGE);
      return;
    }
    await sendCode(normalized);
  }

  async function onCheckCode(event: React.FormEvent) {
    event.preventDefault();
    if (!sentTo) return;
    if (code.length !== PHONE_CODE_LENGTH) {
      showError(
        `Enter the ${PHONE_CODE_LENGTH}-digit code from the text message.`,
      );
      return;
    }
    setError(null);
    setBusy("check");
    try {
      const { error: failure } = await authClient.phoneNumber.verify({
        phoneNumber: sentTo,
        code,
        updatePhoneNumber: true,
      });
      if (failure) {
        showError(codeFailureMessage(failure));
        return;
      }
      forgetPendingPhone();
      setDone(true);
      toast.success("Phone number confirmed", {
        description: `${formatKenyanMobile(sentTo)} is now on your account.`,
      });
    } catch {
      showError(
        "We couldn't check the code. Check your connection and try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  function useDifferentNumber() {
    setSentTo(null);
    setCode("");
    setError(null);
    setResendAt(0);
    forgetPendingPhone();
  }

  async function signOut() {
    signingOut.current = true;
    await authClient.signOut({
      fetchOptions: {
        onSuccess: () => router.push("/"),
        onError: (ctx) => {
          signingOut.current = false;
          toast.error(ctx.error.message || "Failed to log out");
        },
      },
    });
  }

  if (isPending || !user || confirmed) {
    // The layout around this page already provides <main>.
    return (
      <div className="flex justify-center py-10">
        <Spinner className="size-6" />
      </div>
    );
  }

  const checking = busy === "check" || done;

  return (
    <div className="flex flex-col gap-8">
      {sentTo === null ? (
        <>
          <AuthHeading title="Confirm your phone number">
            We&apos;ll text you a {PHONE_CODE_LENGTH}-digit code to check the
            number is yours. You need a confirmed number to start a fundraiser,
            and you can use it to sign in.
          </AuthHeading>

          <form
            onSubmit={onSendCode}
            noValidate
            className="flex flex-col gap-5"
          >
            <Field>
              <FieldLabel htmlFor="phoneNumber">Phone number</FieldLabel>
              <Input
                ref={phoneRef}
                id="phoneNumber"
                type="tel"
                inputMode="tel"
                autoComplete="tel"
                placeholder="0712 345 678"
                className="h-11 px-3.5"
                value={phone}
                onChange={(event) => {
                  setPhone(event.target.value);
                  setError(null);
                }}
                aria-invalid={!!error}
                aria-describedby={
                  error ? "phoneNumber-error" : "phoneNumber-hint"
                }
                autoFocus
              />
              {error ? (
                <FieldError id="phoneNumber-error" className="text-sm">
                  {error}
                </FieldError>
              ) : (
                <p
                  id="phoneNumber-hint"
                  className="text-sm text-muted-foreground"
                >
                  A Kenyan mobile number, like 0712 345 678.
                </p>
              )}
            </Field>

            <SubmitButton
              pending={busy === "send"}
              pendingLabel="Sending code..."
            >
              Send code
            </SubmitButton>
          </form>
        </>
      ) : (
        <>
          <AuthHeading title="Enter your code">
            We texted a {PHONE_CODE_LENGTH}-digit code to{" "}
            <span className="font-medium text-foreground">
              {formatKenyanMobile(sentTo)}
            </span>
            . It works for {PHONE_CODE_MINUTES} minutes.
          </AuthHeading>

          <form
            onSubmit={onCheckCode}
            noValidate
            className="flex flex-col gap-5"
          >
            <Field>
              <FieldLabel htmlFor="code">Code</FieldLabel>
              <Input
                ref={codeRef}
                id="code"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                pattern="[0-9]*"
                maxLength={PHONE_CODE_LENGTH}
                placeholder={"0".repeat(PHONE_CODE_LENGTH)}
                className="h-12 text-center font-mono text-xl tracking-[0.4em]"
                value={code}
                onChange={(event) => {
                  setCode(
                    event.target.value
                      .replace(/\D/g, "")
                      .slice(0, PHONE_CODE_LENGTH),
                  );
                  setError(null);
                }}
                aria-invalid={!!error}
                aria-describedby={error ? "code-error" : undefined}
                disabled={checking}
                autoFocus
              />
              {error && (
                <FieldError id="code-error" className="text-sm">
                  {error}
                </FieldError>
              )}
            </Field>

            <div className="flex flex-col gap-2">
              <SubmitButton pending={checking} pendingLabel="Checking...">
                Confirm number
              </SubmitButton>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="h-11 w-full"
                disabled={busy !== null || done || secondsLeft > 0}
                onClick={() => sendCode(sentTo)}
              >
                {busy === "send"
                  ? "Sending code..."
                  : secondsLeft > 0
                    ? `Send a new code in ${secondsLeft}s`
                    : "Send a new code"}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="lg"
                className="h-11 w-full"
                disabled={checking}
                onClick={useDifferentNumber}
              >
                Use a different number
              </Button>
            </div>
          </form>
        </>
      )}

      <p className="text-center text-sm text-muted-foreground">
        Signed in as {user.email}.{" "}
        <button
          type="button"
          onClick={signOut}
          className="underline underline-offset-4 hover:text-foreground"
        >
          Sign out
        </button>
      </p>
    </div>
  );
}

export default function VerifyPhonePage() {
  // useSearchParams needs a Suspense boundary so the page can still be built
  // ahead of time.
  return (
    <Suspense>
      <VerifyPhoneForm />
    </Suspense>
  );
}
