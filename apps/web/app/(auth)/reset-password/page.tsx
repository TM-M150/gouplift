"use client";

import { Suspense, useState } from "react";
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
import { Spinner } from "@/components/ui/spinner";
import {
  resetPasswordSchema,
  ResetPasswordValues,
} from "@gouplift/shared/validations/auth";
import { authClient } from "@/lib/auth-client";

function ResetPasswordForm() {
  const router = useRouter();
  const token = useSearchParams().get("token");
  const [serverError, setServerError] = useState<string | null>(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<ResetPasswordValues>({
    resolver: zodResolver(resetPasswordSchema),
    defaultValues: { password: "", confirmPassword: "" },
  });

  if (!token) {
    return (
      <div className="flex flex-col gap-8">
        <AuthHeading title="This link doesn't work">
          This password reset link is invalid or has expired.
        </AuthHeading>
        <Link
          href="/forgot-password"
          className="w-fit text-sm font-medium underline underline-offset-4"
        >
          Request a new link
        </Link>
      </div>
    );
  }

  const onSubmit = async (data: ResetPasswordValues) => {
    setServerError(null);
    const { error } = await authClient.resetPassword({
      newPassword: data.password,
      token,
    });

    if (error) {
      setServerError(error.message ?? "Could not reset your password.");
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
