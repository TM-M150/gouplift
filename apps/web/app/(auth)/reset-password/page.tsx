"use client";

import { Suspense, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import {
  AuthHeading,
  AuthNotice,
  FormPasswordField,
  SubmitButton,
} from "@/components/web/auth/auth-form-parts";
import { buttonVariants } from "@/components/ui/button";
import { Spinner } from "@/components/ui/spinner";
import {
  resetPasswordSchema,
  ResetPasswordValues,
} from "@gouplift/shared/validations/auth";
import {
  PASSWORD_RESET_SAVE_FAILED_MESSAGE,
  passwordResetFailure,
} from "@gouplift/shared/password-reset";
import { authClient } from "@/lib/auth-client";

/**
 * The page for a link that can't be used: no link, an old one, or one already
 * used. `takeFocus` is for when it replaces the form the person was filling in,
 * who would otherwise be left on nothing.
 */
function DeadLink({
  children,
  takeFocus = false,
}: {
  children: string;
  takeFocus?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (takeFocus) ref.current?.focus();
  }, [takeFocus]);

  return (
    <div ref={ref} tabIndex={-1} className="flex flex-col gap-8 outline-none">
      <AuthHeading title="This link doesn't work">{children}</AuthHeading>
      <Link
        href="/forgot-password"
        className={buttonVariants({
          size: "lg",
          className: "h-11 w-full",
        })}
      >
        Get a new link
      </Link>
      <Link
        href="/sign-in"
        className="w-fit text-sm font-medium underline underline-offset-4"
      >
        Back to sign in
      </Link>
    </div>
  );
}

function ResetPasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get("token");
  const [serverError, setServerError] = useState<string | null>(null);
  // The server turned the link down, so a different password won't help.
  const [linkFailure, setLinkFailure] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  // A link that was never good (no token in the address) or that the server
  // has just refused (expired, or already used): the only way on is a new one.
  if (!token) {
    return (
      <DeadLink>
        This password reset link is invalid or has expired. Ask for a new one
        and we&apos;ll email it to you.
      </DeadLink>
    );
  }
  if (linkFailure) return <DeadLink takeFocus>{linkFailure}</DeadLink>;

  const onSubmit = async (data: ResetPasswordValues) => {
    setServerError(null);
    try {
      const { error } = await authClient.resetPassword({
        newPassword: data.password,
        token,
      });

      if (error) {
        const failure = passwordResetFailure(error);
        if (failure.linkExpired) setLinkFailure(failure.message);
        else setServerError(failure.message);
        return;
      }
    } catch {
      setServerError(PASSWORD_RESET_SAVE_FAILED_MESSAGE);
      return;
    }

    toast.success("Password updated — sign in with your new password.");
    router.push("/sign-in");
  };

  return (
    <div className="flex flex-col gap-8">
      <AuthHeading title="Choose a new password">
        You&apos;ll use it the next time you sign in.
      </AuthHeading>

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="flex flex-col gap-5"
      >
        {serverError && <AuthNotice>{serverError}</AuthNotice>}

        <FormPasswordField
          id="password"
          label="New password"
          hint="At least 8 characters, with a capital letter and a number."
          registration={register("password")}
          error={errors.password?.message}
        />

        <FormPasswordField
          id="confirmPassword"
          label="Confirm password"
          registration={register("confirmPassword")}
          error={errors.confirmPassword?.message}
        />

        <SubmitButton pending={isSubmitting} pendingLabel="Updating...">
          Update password
        </SubmitButton>
      </form>
    </div>
  );
}

export default function ResetPasswordPage() {
  // The layout around this page already provides <main>.
  return (
    <Suspense fallback={<Spinner className="mx-auto" />}>
      <ResetPasswordForm />
    </Suspense>
  );
}
