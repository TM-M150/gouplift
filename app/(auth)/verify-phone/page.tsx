"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { authClient } from "@/lib/auth-client";
import {
  KENYAN_MOBILE_MESSAGE,
  codeFailureMessage,
  PHONE_CODE_LENGTH,
  PHONE_CODE_MINUTES,
  PHONE_RESEND_SECONDS,
  formatKenyanMobile,
  normalizeKenyanMobile,
} from "@/lib/phone";
import { afterConfirmationPath } from "@/lib/verify-phone";
import {
  forgetPendingPhone,
  readPendingPhone,
  rememberPendingPhone,
} from "@/lib/pending-phone";
import { signInHref } from "@/lib/safe-redirect";

const RESEND_MS = PHONE_RESEND_SECONDS * 1000;
const CODE_LIFETIME_MS = PHONE_CODE_MINUTES * 60 * 1000;

/** Seconds left until `endsAt`, counting down once a second while there are any. */
function useSecondsLeft(endsAt: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (endsAt <= Date.now()) return;
    const id = setInterval(() => {
      const current = Date.now();
      setNow(current);
      if (current >= endsAt) clearInterval(id);
    }, 500);
    return () => clearInterval(id);
  }, [endsAt]);
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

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
        setError(
          failure.message ||
            "We couldn't send the code. Please try again in a few minutes.",
        );
        return;
      }
      rememberPendingPhone(to, true);
      setSentTo(to);
      setCode("");
      setResendAt(nextResendAt());
      toast.success("Code sent", {
        description: `We texted a ${PHONE_CODE_LENGTH}-digit code to ${formatKenyanMobile(to)}.`,
      });
    } catch {
      setError("We couldn't send the code. Check your connection and try again.");
    } finally {
      setBusy(null);
    }
  }

  async function onSendCode(event: React.FormEvent) {
    event.preventDefault();
    const normalized = normalizeKenyanMobile(phone);
    if (!normalized) {
      setError(KENYAN_MOBILE_MESSAGE);
      return;
    }
    await sendCode(normalized);
  }

  async function onCheckCode(event: React.FormEvent) {
    event.preventDefault();
    if (!sentTo) return;
    if (code.length !== PHONE_CODE_LENGTH) {
      setError(`Enter the ${PHONE_CODE_LENGTH}-digit code from the text message.`);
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
        setError(codeFailureMessage(failure));
        return;
      }
      forgetPendingPhone();
      setDone(true);
      toast.success("Phone number confirmed", {
        description: `${formatKenyanMobile(sentTo)} is now on your account.`,
      });
    } catch {
      setError("We couldn't check the code. Check your connection and try again.");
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
    return (
      <main className="flex min-h-svh flex-col items-center justify-center bg-muted p-6">
        <Spinner className="size-6" />
      </main>
    );
  }

  const checking = busy === "check" || done;

  return (
    <main className="flex min-h-svh flex-col items-center justify-center bg-muted p-6 md:p-10">
      <div className="w-full max-w-sm md:max-w-md">
        <div className="flex flex-col gap-6">
          <Card className="overflow-hidden p-0">
            <CardContent className="p-6 md:p-8">
              {sentTo === null ? (
                <form onSubmit={onSendCode} noValidate>
                  <FieldGroup>
                    <FieldSet>
                      <div className="flex flex-col items-center gap-2 text-center">
                        <FieldLegend>
                          <h1 className="text-2xl font-bold">
                            Confirm your phone number
                          </h1>
                        </FieldLegend>
                        <FieldDescription>
                          <span className="text-balance text-muted-foreground">
                            We&apos;ll text you a {PHONE_CODE_LENGTH}-digit code
                            to check the number is yours. You need a confirmed
                            number to start a fundraiser, and you can use it to
                            sign in.
                          </span>
                        </FieldDescription>
                      </div>

                      {error && (
                        <div
                          role="alert"
                          className="rounded-md bg-destructive/15 p-3 text-center text-xs font-medium text-destructive"
                        >
                          {error}
                        </div>
                      )}

                      <Field>
                        <FieldLabel htmlFor="phoneNumber">
                          Phone number
                        </FieldLabel>
                        <Input
                          id="phoneNumber"
                          type="tel"
                          inputMode="tel"
                          autoComplete="tel"
                          placeholder="e.g., 0712 345 678"
                          value={phone}
                          onChange={(event) => setPhone(event.target.value)}
                          aria-invalid={!!error}
                          autoFocus
                        />
                      </Field>
                    </FieldSet>

                    <Field>
                      <Button type="submit" className="w-full" disabled={busy !== null}>
                        {busy === "send" ? (
                          <>
                            <Spinner className="mr-2" />
                            Sending code...
                          </>
                        ) : (
                          "Send code"
                        )}
                      </Button>
                    </Field>
                  </FieldGroup>
                </form>
              ) : (
                <form onSubmit={onCheckCode} noValidate>
                  <FieldGroup>
                    <FieldSet>
                      <div className="flex flex-col items-center gap-2 text-center">
                        <FieldLegend>
                          <h1 className="text-2xl font-bold">Enter your code</h1>
                        </FieldLegend>
                        <FieldDescription>
                          <span className="text-balance text-muted-foreground">
                            We texted a {PHONE_CODE_LENGTH}-digit code to{" "}
                            <span className="font-medium text-foreground">
                              {formatKenyanMobile(sentTo)}
                            </span>
                            . It works for {PHONE_CODE_MINUTES} minutes.
                          </span>
                        </FieldDescription>
                      </div>

                      {error && (
                        <div
                          role="alert"
                          className="rounded-md bg-destructive/15 p-3 text-center text-xs font-medium text-destructive"
                        >
                          {error}
                        </div>
                      )}

                      <Field>
                        <FieldLabel htmlFor="code">Code</FieldLabel>
                        <Input
                          id="code"
                          type="text"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          pattern="[0-9]*"
                          maxLength={PHONE_CODE_LENGTH}
                          placeholder={"0".repeat(PHONE_CODE_LENGTH)}
                          className="text-center font-mono text-lg tracking-[0.4em]"
                          value={code}
                          onChange={(event) =>
                            setCode(
                              event.target.value
                                .replace(/\D/g, "")
                                .slice(0, PHONE_CODE_LENGTH),
                            )
                          }
                          aria-invalid={!!error}
                          disabled={checking}
                          autoFocus
                        />
                      </Field>
                    </FieldSet>

                    <Field>
                      <Button type="submit" className="w-full" disabled={checking}>
                        {checking ? (
                          <>
                            <Spinner className="mr-2" />
                            Checking...
                          </>
                        ) : (
                          "Confirm number"
                        )}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        className="w-full"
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
                        className="w-full"
                        disabled={checking}
                        onClick={useDifferentNumber}
                      >
                        Use a different number
                      </Button>
                    </Field>
                  </FieldGroup>
                </form>
              )}
            </CardContent>
          </Card>

          <FieldDescription className="px-6 text-center">
            Signed in as {user.email}.{" "}
            <button
              type="button"
              onClick={signOut}
              className="underline underline-offset-4 hover:text-foreground"
            >
              Sign out
            </button>
          </FieldDescription>
        </div>
      </div>
    </main>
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
