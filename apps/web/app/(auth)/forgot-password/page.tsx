"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import {
  AuthHeading,
  AuthNotice,
  FormTextField,
  SubmitButton,
} from "@/components/web/auth/auth-form-parts";
import { useSecondsLeft } from "@/components/web/auth/use-seconds-left";
import {
  forgotPasswordSchema,
  ForgotPasswordValues,
} from "@gouplift/shared/validations/auth";
import {
  PASSWORD_RESET_LINK_LIFETIME,
  PASSWORD_RESET_REQUEST_FAILED_MESSAGE,
  PASSWORD_RESET_RESEND_SECONDS,
} from "@gouplift/shared/password-reset";
import { authClient } from "@/lib/auth-client";

/**
 * Asks for a reset link. The answer is the same whether or not the address
 * has an account, so this can't be used to find out who is registered. It is
 * false only when the request itself failed (no connection, a server error,
 * too many tries), and then nothing was sent.
 */
async function requestLink(email: string): Promise<boolean> {
  try {
    const { error } = await authClient.requestPasswordReset({
      email,
      redirectTo: "/reset-password",
    });
    return !error;
  } catch {
    return false;
  }
}

const nextResendAt = () => Date.now() + PASSWORD_RESET_RESEND_SECONDS * 1000;

export default function ForgotPasswordPage() {
  // The address the link was asked for; the "check your email" page shows once
  // there is one.
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [resendAt, setResendAt] = useState(0);
  const [resending, setResending] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const secondsLeft = useSecondsLeft(resendAt);

  const {
    register,
    handleSubmit,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  // The page changes under the person's hands: the form goes and another
  // takes its place. Keyboard and screen reader users are taken to the new
  // one, or they would be left on nothing.
  const sentRef = useRef<HTMLDivElement>(null);
  const wasSent = useRef(false);
  useEffect(() => {
    if (sentTo !== null) {
      sentRef.current?.focus();
    } else if (wasSent.current) {
      setFocus("email");
    }
    wasSent.current = sentTo !== null;
  }, [sentTo, setFocus]);

  const onSubmit = async (data: ForgotPasswordValues) => {
    setServerError(null);
    if (await requestLink(data.email)) {
      setSentTo(data.email);
      setResendAt(nextResendAt());
    } else {
      setServerError(PASSWORD_RESET_REQUEST_FAILED_MESSAGE);
      setFocus("email");
    }
  };

  async function resend() {
    if (sentTo === null || resending) return;
    setServerError(null);
    setResending(true);
    const sent = await requestLink(sentTo);
    setResending(false);
    if (sent) {
      setResendAt(nextResendAt());
      toast.success("We've sent the link again");
    } else {
      setServerError(PASSWORD_RESET_REQUEST_FAILED_MESSAGE);
    }
  }

  if (sentTo !== null) {
    return (
      <div
        ref={sentRef}
        tabIndex={-1}
        className="flex flex-col gap-8 outline-none"
      >
        <AuthHeading
          title="Check your email"
          icon={
            <div className="flex size-12 items-center justify-center rounded-full bg-mint text-primary">
              <MailCheck className="size-6" aria-hidden />
            </div>
          }
        >
          If an account exists for{" "}
          <span className="break-all font-medium text-foreground">
            {sentTo}
          </span>
          , we&apos;ve sent a link to reset your password. It works once, for{" "}
          {PASSWORD_RESET_LINK_LIFETIME}. Nothing yet? Check your spam folder.
        </AuthHeading>

        <div className="flex flex-col gap-2">
          {serverError && <AuthNotice>{serverError}</AuthNotice>}
          <Button
            type="button"
            variant="outline"
            size="lg"
            className="h-11 w-full"
            disabled={resending || secondsLeft > 0}
            onClick={resend}
          >
            {resending
              ? "Sending..."
              : secondsLeft > 0
                ? `Send it again in ${secondsLeft}s`
                : "Send it again"}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="lg"
            className="h-11 w-full"
            disabled={resending}
            onClick={() => {
              setServerError(null);
              setResendAt(0);
              setSentTo(null);
            }}
          >
            Use a different email
          </Button>
        </div>

        <Link
          href="/sign-in"
          className="w-fit text-sm font-medium underline underline-offset-4"
        >
          Back to sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-8">
      <AuthHeading title="Forgot your password?">
        Enter your email and we&apos;ll send you a link to reset it.
      </AuthHeading>

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="flex flex-col gap-5"
      >
        {serverError && <AuthNotice>{serverError}</AuthNotice>}

        <FormTextField
          id="email"
          type="email"
          label="Email"
          placeholder="you@example.com"
          autoComplete="email"
          registration={register("email")}
          error={errors.email?.message}
        />

        <SubmitButton pending={isSubmitting} pendingLabel="Sending...">
          Send reset link
        </SubmitButton>
      </form>

      <p className="text-center text-sm text-muted-foreground">
        Remembered it?{" "}
        <Link
          href="/sign-in"
          className="font-medium text-foreground underline underline-offset-4"
        >
          Sign in
        </Link>
      </p>
    </div>
  );
}
