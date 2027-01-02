"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Turnstile } from "@marsidev/react-turnstile";

import {
  AuthHeading,
  AuthNotice,
  FormPasswordField,
  FormTextField,
  GoogleButton,
  OrDivider,
  SubmitButton,
} from "@/components/web/auth/auth-form-parts";
import { signUpSchema, SignUpValues } from "@gouplift/shared/validations/auth";
import { authClient } from "@/lib/auth-client";
import { confirmationCallbackURL } from "@gouplift/shared/email-confirmation";
import {
  AFTER_SIGN_IN_DEFAULT,
  safeNextPath,
  signInHref,
} from "@gouplift/shared/safe-redirect";
import { LegalAgreementBox } from "@/components/web/legal/legal-agreement-box";
import { CAPTCHA_RESPONSE_HEADER } from "@gouplift/shared/captcha";
import { LEGAL_ACCEPT_SIGN_UP_MESSAGE } from "@gouplift/shared/legal";
import {
  forgetLegalAgreement,
  rememberLegalAgreement,
} from "@/lib/legal-agreement";
import { FORM_PATH } from "@/lib/fundraiser-draft";
import { useKeptFundraiserDraft } from "@/components/web/fundraiser/use-kept-fundraiser-draft";

// Helper to format names
function toProperCase(str: string): string {
  if (!str) return "";
  return str
    .trim()
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function SignupForm() {
  const [serverError, setServerError] = useState<string | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  // Bumped to put a new check on the page (see below).
  const [turnstileRound, setTurnstileRound] = useState(0);
  const router = useRouter();
  // Where to go afterwards: the page that sent them here, if it was one of ours.
  const requestedNext = useSearchParams().get("next");
  const next = safeNextPath(requestedNext);
  // Sent here from the fundraiser form, which is holding their answers.
  const publishing = useKeptFundraiserDraft() && next === FORM_PATH;

  const {
    register,
    control,
    handleSubmit,
    getValues,
    setError,
    clearErrors,
    setFocus,
    formState: { errors, isSubmitting },
  } = useForm<SignUpValues>({
    resolver: zodResolver(signUpSchema),
    defaultValues: {
      firstName: "",
      middleName: "",
      lastName: "",
      email: "",
      password: "",
      confirmPassword: "",
      acceptedLegal: false,
    },
  });

  const onSubmit = async (data: SignUpValues) => {
    setServerError(null);

    if (!turnstileToken) {
      setServerError("Please complete the CAPTCHA.");
      return;
    }

    const firstName = toProperCase(data.firstName);
    const middleName = data.middleName ? toProperCase(data.middleName) : "";
    const lastName = toProperCase(data.lastName);
    const fullName = [firstName, middleName, lastName]
      .filter(Boolean)
      .join(" ");

    // Noted before the call, because the account is signed in the moment it
    // exists; the recorder tells the server once that is so.
    rememberLegalAgreement();
    const { error } = await authClient.signUp.email({
      email: data.email,
      password: data.password,
      name: fullName,
      // Where the link in the confirmation email lands.
      callbackURL: confirmationCallbackURL(requestedNext),
      // The server checks this with Cloudflare before it makes the account.
      fetchOptions: { headers: { [CAPTCHA_RESPONSE_HEADER]: turnstileToken } },
    });

    // A token works once, whatever happened to the sign-up, so the next try
    // needs a fresh one: a new key makes a new check.
    setTurnstileToken(null);
    setTurnstileRound((round) => round + 1);

    if (error) {
      forgetLegalAgreement();
      const errorMsg = error.message || "Failed to create account.";
      setServerError(errorMsg);
      toast.error("Sign up failed", { description: errorMsg });
    } else {
      toast.success("Account created successfully!", {
        description: `We sent a confirmation link to ${data.email}. ${
          next === AFTER_SIGN_IN_DEFAULT
            ? "Redirecting you to your profile..."
            : "Taking you back..."
        }`,
      });
      router.push(next);
    }
  };

  return (
    <div className="flex flex-col gap-8">
      <AuthHeading title="Create your account">
        {publishing
          ? "Last step: create your free account to publish your fundraiser. Your answers are waiting for you."
          : "We'll email you a link to confirm your address."}
      </AuthHeading>

      <form
        onSubmit={handleSubmit(onSubmit)}
        noValidate
        className="flex flex-col gap-5"
      >
        {serverError && <AuthNotice>{serverError}</AuthNotice>}

        <div className="grid grid-cols-2 gap-4">
          <FormTextField
            id="firstName"
            label="First name"
            placeholder="Wanjiru"
            autoComplete="given-name"
            registration={register("firstName")}
            error={errors.firstName?.message}
          />
          <FormTextField
            id="lastName"
            label="Last name"
            placeholder="Kamau"
            autoComplete="family-name"
            registration={register("lastName")}
            error={errors.lastName?.message}
          />
        </div>

        <FormTextField
          id="middleName"
          label="Middle name (optional)"
          autoComplete="additional-name"
          registration={register("middleName")}
          error={errors.middleName?.message}
        />

        <FormTextField
          id="email"
          type="email"
          label="Email"
          placeholder="you@example.com"
          autoComplete="email"
          registration={register("email")}
          error={errors.email?.message}
        />

        <FormPasswordField
          id="password"
          label="Password"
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

        <Controller
          control={control}
          name="acceptedLegal"
          render={({ field, fieldState }) => (
            <LegalAgreementBox
              id="acceptedLegal"
              ref={field.ref}
              checked={field.value}
              onCheckedChange={(checked) => {
                field.onChange(checked);
                // An error set by the Google button isn't cleared by a change.
                if (checked) clearErrors("acceptedLegal");
              }}
              error={fieldState.error?.message}
            />
          )}
        />

        <Turnstile
          key={turnstileRound}
          siteKey={process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY!}
          onSuccess={setTurnstileToken}
          onExpire={() => setTurnstileToken(null)}
        />

        <SubmitButton pending={isSubmitting} pendingLabel="Creating account...">
          Create account
        </SubmitButton>
      </form>

      <OrDivider />

      <GoogleButton
        onClick={() => {
          // Google makes the account too, so it needs the same agreement.
          if (!getValues("acceptedLegal")) {
            setError("acceptedLegal", {
              type: "manual",
              message: LEGAL_ACCEPT_SIGN_UP_MESSAGE,
            });
            setFocus("acceptedLegal");
            return;
          }
          rememberLegalAgreement();
          void authClient.signIn.social({
            provider: "google",
            callbackURL: next,
            // Google errors are explained on the sign-in page.
            errorCallbackURL: signInHref(requestedNext),
          });
        }}
      />

      <div className="flex flex-col gap-4 text-center text-sm text-muted-foreground">
        <p>
          Already have an account?{" "}
          <Link
            href={signInHref(requestedNext)}
            className="font-medium text-foreground underline underline-offset-4"
          >
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function SignupPage() {
  // useSearchParams needs a Suspense boundary so the page can still be built
  // ahead of time.
  return (
    <Suspense>
      <SignupForm />
    </Suspense>
  );
}
