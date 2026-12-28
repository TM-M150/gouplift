"use client";

import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";

import {
  AuthHeading,
  AuthNotice,
  FormPasswordField,
  FormTextField,
  GoogleButton,
  OrDivider,
  SubmitButton,
} from "@/components/web/auth/auth-form-parts";
import { signInSchema, SignInValues } from "@gouplift/shared/validations/auth";
import { authClient } from "@/lib/auth-client";
import {
  NOT_CONFIRMED_SIGN_IN_MESSAGE,
  PHONE_NOT_CONFIRMED_CODE,
  SIGN_IN_IDENTIFIER_MESSAGE,
  parseSignInIdentifier,
} from "@gouplift/shared/phone";
import {
  AFTER_SIGN_IN_DEFAULT,
  safeNextPath,
  signInHref,
  signUpHref,
} from "@gouplift/shared/safe-redirect";
import {
  signInErrorNotice,
  type SignInNotice,
} from "@gouplift/shared/sign-in-errors";
import { FORM_PATH } from "@/lib/fundraiser-draft";
import { useAfterSignIn } from "@/components/web/auth/use-after-sign-in";
import { useKeptFundraiserDraft } from "@/components/web/fundraiser/use-kept-fundraiser-draft";

function SignInForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const router = useRouter();
  const searchParams = useSearchParams();
  // Where to go afterwards: the page that sent them here, if it was one of ours.
  const requestedNext = searchParams.get("next");
  const next = safeNextPath(requestedNext);
  const afterSignIn = useAfterSignIn(next);
  // Sent here from the fundraiser form, which is holding their answers.
  const publishing = useKeptFundraiserDraft() && next === FORM_PATH;

  // Google sends people back here with `?error=...` when it couldn't sign them
  // in. We keep the notice (our own words, from the code) and tidy the address,
  // so a refresh doesn't show it again.
  const [notice, setNotice] = useState<SignInNotice | null>(() =>
    signInErrorNotice(searchParams.get("error")),
  );
  const hasErrorInAddress =
    searchParams.has("error") || searchParams.has("error_description");
  useEffect(() => {
    if (hasErrorInAddress) {
      router.replace(signInHref(requestedNext), { scroll: false });
    }
  }, [hasErrorInAddress, requestedNext, router]);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: {
      identifier: "",
      password: "",
    },
  });

  const onSubmit = async (data: SignInValues) => {
    setServerError(null);
    setNotice(null);

    // An email address, or a Kenyan mobile number tidied to +254XXXXXXXXX so it
    // matches however it was typed when the account was made. The form has
    // already turned anything else away.
    const identifier = parseSignInIdentifier(data.identifier);
    if (!identifier) {
      setServerError(SIGN_IN_IDENTIFIER_MESSAGE);
      return;
    }

    const response =
      identifier.kind === "email"
        ? await authClient.signIn.email({
            email: identifier.email,
            password: data.password,
          })
        : await authClient.signIn.phoneNumber({
            phoneNumber: identifier.phoneNumber,
            password: data.password,
          });

    if (response.error) {
      // A number that was never confirmed can't sign in by phone; say what to do.
      const errorMsg =
        response.error.code === PHONE_NOT_CONFIRMED_CODE
          ? NOT_CONFIRMED_SIGN_IN_MESSAGE
          : response.error.message || "Invalid credentials provided.";
      setServerError(errorMsg);
      toast.error("Sign in failed", { description: errorMsg });
    } else {
      toast.success("Welcome back!", {
        description:
          next === AFTER_SIGN_IN_DEFAULT
            ? "Redirecting your profile..."
            : "Taking you back...",
      });
      afterSignIn();
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <AuthHeading title="Welcome back">
        {publishing
          ? "Sign in to publish your fundraiser. Your answers are waiting for you."
          : "Sign in to your GoUplift account."}
      </AuthHeading>

      {notice && (
        <AuthNotice tone={notice.tone} title={notice.title}>
          {notice.message}
        </AuthNotice>
      )}

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="flex flex-col gap-5"
      >
        {serverError && <AuthNotice>{serverError}</AuthNotice>}

        <FormTextField
          id="identifier"
          label="Email or phone number"
          placeholder="you@example.com or 0712 345 678"
          autoComplete="username"
          registration={register("identifier")}
          error={errors.identifier?.message}
        />

        <FormPasswordField
          id="password"
          label="Password"
          autoComplete="current-password"
          registration={register("password")}
          error={errors.password?.message}
          action={
            <Link
              href="/forgot-password"
              className="-my-3 inline-block py-3 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
            >
              Forgot password?
            </Link>
          }
        />

        <SubmitButton pending={isSubmitting} pendingLabel="Signing in...">
          Sign in
        </SubmitButton>
      </form>

      <OrDivider />

      <GoogleButton
        onClick={() => {
          setNotice(null);
          // If Google can't sign them in, they come back to this page (still
          // heading where they were going) and are told why.
          void authClient.signIn.social({
            provider: "google",
            callbackURL: next,
            errorCallbackURL: signInHref(requestedNext),
          });
        }}
      />

      <div className="flex flex-col gap-4 text-center text-sm text-muted-foreground">
        <p>
          New to GoUplift?{" "}
          <Link
            href={signUpHref(requestedNext)}
            className="font-medium text-foreground underline underline-offset-4"
          >
            Create an account
          </Link>
        </p>
        <p className="text-[0.8125rem] leading-relaxed">
          By continuing, you agree to our{" "}
          <Link href="/terms" className="underline underline-offset-4">
            Terms of Use
          </Link>{" "}
          and{" "}
          <Link href="/privacy" className="underline underline-offset-4">
            Privacy Policy
          </Link>
          .
        </p>
      </div>
    </div>
  );
}

export default function SignInPage() {
  // useSearchParams needs a Suspense boundary so the page can still be built
  // ahead of time.
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
