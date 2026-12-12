"use client";

import { useState } from "react";
import Link from "next/link";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { MailCheck } from "lucide-react";

import {
  AuthHeading,
  FormTextField,
  SubmitButton,
} from "@/components/web/auth/auth-form-parts";
import {
  forgotPasswordSchema,
  ForgotPasswordValues,
} from "@gouplift/shared/validations/auth";
import { authClient } from "@/lib/auth-client";

export default function ForgotPasswordPage() {
  const [sent, setSent] = useState(false);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: "" },
  });

  const onSubmit = async (data: ForgotPasswordValues) => {
    await authClient.requestPasswordReset({
      email: data.email,
      redirectTo: "/reset-password",
    });
    // Same message whether or not the address has an account —
    // don't let this endpoint reveal which emails are registered.
    setSent(true);
  };

  if (sent) {
    return (
      <div className="flex flex-col gap-8">
        <AuthHeading
          title="Check your email"
          icon={
            <div className="flex size-12 items-center justify-center rounded-full bg-mint text-primary">
              <MailCheck className="size-6" aria-hidden />
            </div>
          }
        >
          If an account exists for that address, we&apos;ve sent a link to reset
          your password.
        </AuthHeading>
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
