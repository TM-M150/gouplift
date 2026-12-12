"use client";

import * as React from "react";
import Image from "next/image";
import { ImageOff, Trash2, Undo2, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { OrganizationLogo } from "@/components/web/organization/organization-logo";
import { prepareProfileImage } from "@/lib/image-resize";
import {
  ACCEPTED_IMAGE_INPUT,
  PROFILE_IMAGES,
  validateChosenImage,
  type ProfileImageKind,
} from "@gouplift/shared/organization-images";
import { canOptimizeImage } from "@/lib/share";
import { cn } from "@/lib/utils";

/**
 * What is to happen to a picture when the form is saved: nothing, it is taken
 * away, or a new one (already made small, see prepareProfileImage) replaces it.
 * Nothing is uploaded until then.
 */
export type ImageDraft =
  | { kind: "keep" }
  | { kind: "remove" }
  | { kind: "new"; file: File; previewUrl: string };

export const KEEP: ImageDraft = { kind: "keep" };

function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

/**
 * Choose, replace or remove an organization's logo or banner, shown the way the
 * public page shows it: the logo in its white tile (its first letters when
 * there is none), the banner cropped as the top of the page crops it.
 */
export function ImageField({
  kind,
  title,
  help,
  organizationName,
  currentUrl,
  draft,
  onChange,
  disabled,
}: {
  kind: ProfileImageKind;
  title: string;
  help: string;
  organizationName: string;
  /** What the page shows now. */
  currentUrl: string | null;
  draft: ImageDraft;
  onChange: (draft: ImageDraft) => void;
  disabled?: boolean;
}) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const titleId = React.useId();
  const helpId = React.useId();
  const errorId = React.useId();
  const [error, setError] = React.useState<string | null>(null);
  const [preparing, setPreparing] = React.useState(false);

  // A picture chosen but not yet saved is held by the browser until it is
  // replaced, cancelled or the form is closed.
  const previewUrl = draft.kind === "new" ? draft.previewUrl : null;
  React.useEffect(
    () => () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    },
    [previewUrl],
  );

  const shown =
    draft.kind === "new"
      ? draft.previewUrl
      : draft.kind === "remove"
        ? null
        : currentUrl;
  const label = PROFILE_IMAGES[kind].label;

  async function handleSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Cleared so choosing the same file again, after cancelling, still fires.
    event.target.value = "";
    if (!file) return;

    const problem = validateChosenImage(file, kind);
    if (problem) {
      setError(problem);
      return;
    }

    setError(null);
    setPreparing(true);
    try {
      const prepared = await prepareProfileImage(file, kind);
      onChange({
        kind: "new",
        file: prepared,
        previewUrl: URL.createObjectURL(prepared),
      });
    } catch (err) {
      setError(
        err instanceof Error ? err.message : `We couldn't use that ${label}.`,
      );
    } finally {
      setPreparing(false);
    }
  }

  const status =
    draft.kind === "new"
      ? `${draft.file.name} (${formatSize(draft.file.size)}) will be saved when you press Save changes.`
      : draft.kind === "remove"
        ? `The ${label} will be removed when you press Save changes.`
        : null;

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p id={titleId} className="text-sm font-medium">
          {title}
        </p>
        <p id={helpId} className="text-sm text-muted-foreground">
          {help}
        </p>
      </div>

      {kind === "logo" ? (
        <div className="relative flex size-24 items-center justify-center overflow-hidden rounded-2xl bg-white ring-1 ring-border">
          <OrganizationLogo
            name={organizationName}
            logoUrl={shown}
            sizes="96px"
            className="p-2"
            fallbackClassName="bg-secondary text-3xl text-primary"
          />
        </div>
      ) : (
        <div
          className={cn(
            "relative aspect-video w-full overflow-hidden rounded-2xl sm:aspect-[3/1] lg:aspect-[7/2]",
            shown ? "bg-primary" : "border border-dashed bg-muted/40",
          )}
        >
          {shown ? (
            <Image
              src={shown}
              alt="Banner preview"
              fill
              sizes="(min-width: 768px) 700px, 100vw"
              unoptimized={!canOptimizeImage(shown)}
              className="object-cover"
            />
          ) : (
            <div className="flex size-full flex-col items-center justify-center gap-2 px-4 text-center text-sm text-muted-foreground">
              <ImageOff className="size-5" aria-hidden />
              No banner. The top of your page stays plain green.
            </div>
          )}
        </div>
      )}

      <div className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={inputRef}
            type="file"
            className="sr-only"
            tabIndex={-1}
            accept={ACCEPTED_IMAGE_INPUT}
            disabled={disabled || preparing}
            aria-labelledby={titleId}
            aria-describedby={error ? `${helpId} ${errorId}` : helpId}
            onChange={handleSelect}
          />
          <Button
            type="button"
            variant="outline"
            disabled={disabled || preparing}
            onClick={() => inputRef.current?.click()}
          >
            <Upload data-icon="inline-start" />
            {preparing
              ? "Getting it ready…"
              : shown
                ? `Replace ${label}`
                : `Upload ${label}`}
          </Button>

          {draft.kind === "new" && (
            <Button
              type="button"
              variant="ghost"
              disabled={disabled}
              onClick={() => {
                setError(null);
                onChange(KEEP);
              }}
            >
              <Undo2 data-icon="inline-start" />
              Cancel change
            </Button>
          )}
          {draft.kind === "remove" && (
            <Button
              type="button"
              variant="ghost"
              disabled={disabled}
              onClick={() => onChange(KEEP)}
            >
              <Undo2 data-icon="inline-start" />
              Undo remove
            </Button>
          )}
          {draft.kind === "keep" && currentUrl && (
            <Button
              type="button"
              variant="ghost"
              disabled={disabled}
              onClick={() => {
                setError(null);
                onChange({ kind: "remove" });
              }}
            >
              <Trash2 data-icon="inline-start" />
              Remove
            </Button>
          )}
        </div>

        <div role="status" className="text-sm text-muted-foreground">
          {status}
        </div>
      </div>

      {error && (
        <p id={errorId} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}
