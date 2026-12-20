"use client";

import { useState, type ReactNode } from "react";
import type { UseFormRegisterReturn } from "react-hook-form";
import { IconBrandGoogleFilled } from "@tabler/icons-react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";

// The pieces every sign-in page is built from, so they all look and behave
// alike: the heading, the fields, the main button and the Google button.

/** The page's title (and, under it, one line saying what to do). */
export function AuthHeading({
  title,
  icon,
  children,
}: {
  title: string;
  icon?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col gap-3">
      {icon}
      <h1 className="text-balance text-3xl font-semibold tracking-tight">
        {title}
      </h1>
      {children && (
        <p className="text-pretty text-base text-muted-foreground">
          {children}
        </p>
      )}
    </div>
  );
}

/**
 * A message above the form. "error" is for things that went wrong, "info" for
 * things the person should simply know.
 */
export function AuthNotice({
  tone = "error",
  title,
  children,
}: {
  tone?: "error" | "info";
  title?: string;
  children: ReactNode;
}) {
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      data-tone={tone}
      className={cn(
        "rounded-2xl border p-4 text-sm",
        tone === "error"
          ? // The plain red is just under the contrast minimum on its own pale
            // red box, so the text is a shade darker (the dark theme is fine).
            "border-destructive/25 bg-destructive/10 text-[color-mix(in_oklch,var(--destructive),black_30%)] dark:text-destructive"
          : "border-border bg-mint text-foreground",
      )}
    >
      {title && <p className="font-medium">{title}</p>}
      <p
        className={cn(
          title && "mt-1",
          // Darker than the usual grey, which is too faint on the mint.
          tone === "info" && "text-foreground/75",
        )}
      >
        {children}
      </p>
    </div>
  );
}

interface FieldProps {
  id: string;
  label: string;
  registration: UseFormRegisterReturn;
  error?: string;
  placeholder?: string;
  autoComplete?: string;
  /** Small print under the field, shown until there is an error to show. */
  hint?: string;
}

/** A labelled text box that shows its own error. */
export function FormTextField({
  id,
  label,
  registration,
  error,
  placeholder,
  autoComplete,
  hint,
  type = "text",
}: FieldProps & { type?: string }) {
  return (
    <Field>
      <FieldLabel htmlFor={id}>{label}</FieldLabel>
      <Input
        id={id}
        type={type}
        placeholder={placeholder}
        autoComplete={autoComplete}
        aria-invalid={!!error}
        aria-describedby={describedBy(id, error, hint)}
        className="h-11 px-3.5"
        {...registration}
      />
      <FieldMessage id={id} error={error} hint={hint} />
    </Field>
  );
}

/**
 * A password box with a show/hide button. `action` sits opposite the label
 * (for "Forgot password?").
 */
export function FormPasswordField({
  id,
  label,
  registration,
  error,
  placeholder,
  autoComplete = "new-password",
  hint,
  action,
}: FieldProps & { action?: ReactNode }) {
  const [show, setShow] = useState(false);

  return (
    <Field>
      <div className="flex items-center justify-between gap-3">
        <FieldLabel htmlFor={id}>{label}</FieldLabel>
        {action}
      </div>
      <div className="relative">
        <Input
          id={id}
          type={show ? "text" : "password"}
          placeholder={placeholder}
          autoComplete={autoComplete}
          aria-invalid={!!error}
          aria-describedby={describedBy(id, error, hint)}
          className="h-11 px-3.5 pr-11"
          {...registration}
        />
        <button
          type="button"
          onClick={() => setShow((prev) => !prev)}
          aria-label={
            show ? `Hide ${label.toLowerCase()}` : `Show ${label.toLowerCase()}`
          }
          aria-pressed={show}
          className="absolute inset-y-0 right-1 my-auto grid size-9 place-items-center pointer-coarse:size-11 rounded-xl text-muted-foreground outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/30"
        >
          {show ? (
            <EyeOff className="size-4" aria-hidden />
          ) : (
            <Eye className="size-4" aria-hidden />
          )}
        </button>
      </div>
      <FieldMessage id={id} error={error} hint={hint} />
    </Field>
  );
}

function describedBy(id: string, error?: string, hint?: string) {
  if (error) return `${id}-error`;
  if (hint) return `${id}-hint`;
  return undefined;
}

function FieldMessage({
  id,
  error,
  hint,
}: {
  id: string;
  error?: string;
  hint?: string;
}) {
  if (error) {
    return (
      <FieldError id={`${id}-error`} className="text-sm">
        {error}
      </FieldError>
    );
  }
  if (hint) {
    return (
      <p id={`${id}-hint`} className="text-sm text-muted-foreground">
        {hint}
      </p>
    );
  }
  return null;
}

/** The main button of a form: shows a spinner and `pendingLabel` while busy. */
export function SubmitButton({
  pending,
  pendingLabel,
  children,
}: {
  pending: boolean;
  pendingLabel: string;
  children: ReactNode;
}) {
  return (
    <Button type="submit" size="lg" className="h-11 w-full" disabled={pending}>
      {pending ? (
        <>
          <Spinner className="mr-2" />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </Button>
  );
}

/** A thin line with a word in the middle, between the form and Google. */
export function OrDivider() {
  return (
    <div
      role="separator"
      className="flex items-center gap-4 text-sm text-muted-foreground"
    >
      <span className="h-px flex-1 bg-border" />
      or
      <span className="h-px flex-1 bg-border" />
    </div>
  );
}

export function GoogleButton({ onClick }: { onClick: () => void }) {
  return (
    <Button
      type="button"
      variant="outline"
      size="lg"
      className="h-11 w-full gap-2.5"
      onClick={onClick}
    >
      <IconBrandGoogleFilled className="size-4 text-[#EA4335]" aria-hidden />
      Continue with Google
    </Button>
  );
}
