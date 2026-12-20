"use client";

import * as React from "react";
import { CheckCircle2, FileText, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  ACCEPTED_FILE_INPUT,
  validateDocumentFile,
} from "@gouplift/shared/organization-verification";

/** What the slot needs to show. Organization and individual (KYC) slots both fit. */
interface UploadSlot {
  label: string;
  description: string;
  maxFiles: number;
  required: boolean;
}

function formatSize(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// Twice the size it is shown at, so it stays sharp on a phone screen.
const THUMBNAIL_PIXELS = 96;

/**
 * A small picture of a photographed document, so the person can see it is the
 * right one and that it is readable. Drawn at a small size, so a 6 MB photo
 * doesn't sit in memory as one. Null for a PDF, and for a picture the browser
 * can't read (some phone formats): those get an icon.
 */
function useThumbnail(file: File): string | null {
  const [thumbnail, setThumbnail] = React.useState<{
    file: File;
    url: string;
  } | null>(null);

  React.useEffect(() => {
    if (!file.type.startsWith("image/")) return;
    let stale = false;
    createImageBitmap(file)
      .then((bitmap) => {
        if (stale) {
          bitmap.close();
          return;
        }
        const scale = Math.min(
          1,
          THUMBNAIL_PIXELS / Math.max(bitmap.width, bitmap.height),
        );
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(bitmap.width * scale));
        canvas.height = Math.max(1, Math.round(bitmap.height * scale));
        const context = canvas.getContext("2d");
        if (context) {
          // A transparent PNG would turn black as a JPEG.
          context.fillStyle = "#fff";
          context.fillRect(0, 0, canvas.width, canvas.height);
          context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
          setThumbnail({ file, url: canvas.toDataURL("image/jpeg", 0.7) });
        }
        bitmap.close();
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [file]);

  return thumbnail?.file === file ? thumbnail.url : null;
}

function FileThumbnail({ file }: { file: File }) {
  const url = useThumbnail(file);
  if (!url) {
    return (
      <span className="grid size-12 shrink-0 place-items-center rounded-lg bg-muted">
        <FileText className="size-5 text-muted-foreground" aria-hidden />
      </span>
    );
  }
  return (
    // A small picture drawn in the browser, which next/image can't show.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={url}
      alt=""
      className="size-12 shrink-0 rounded-lg border object-cover"
    />
  );
}

interface DocumentUploadSlotProps {
  slot: UploadSlot;
  files: File[];
  onChange: (files: File[]) => void;
  disabled?: boolean;
  /** Highlights the slot, e.g. when a required document is missing on submit. */
  invalid?: boolean;
}

export function DocumentUploadSlot({
  slot,
  files,
  onChange,
  disabled,
  invalid,
}: DocumentUploadSlotProps) {
  const inputRef = React.useRef<HTMLInputElement>(null);
  const titleId = React.useId();
  const [dragging, setDragging] = React.useState(false);
  const isSingle = slot.maxFiles === 1;
  const remaining = slot.maxFiles - files.length;
  const full = !isSingle && remaining <= 0;

  function addFiles(picked: File[]) {
    if (picked.length === 0) return;

    const accepted: File[] = [];
    for (const file of picked) {
      const problem = validateDocumentFile(file);
      if (problem) {
        toast.error(problem);
        continue;
      }
      accepted.push(file);
    }
    if (accepted.length === 0) return;

    // A single-file slot replaces what's there; a multi-file slot adds to it.
    if (isSingle) {
      onChange([accepted[0]]);
      return;
    }

    const fresh = accepted.filter(
      (file) =>
        !files.some(
          (existing) =>
            existing.name === file.name && existing.size === file.size,
        ),
    );
    if (fresh.length > remaining) {
      toast.error(
        `${slot.label}: you can upload up to ${slot.maxFiles} files.`,
      );
    }
    onChange([...files, ...fresh.slice(0, remaining)]);
  }

  function handleSelect(event: React.ChangeEvent<HTMLInputElement>) {
    const picked = Array.from(event.target.files ?? []);
    // Clear the input so choosing the same file again (after removing it) still fires.
    event.target.value = "";
    addFiles(picked);
  }

  function handleDrop(event: React.DragEvent<HTMLDivElement>) {
    event.preventDefault();
    setDragging(false);
    if (disabled || full) return;
    addFiles(Array.from(event.dataTransfer.files));
  }

  function removeFile(index: number) {
    onChange(files.filter((_, i) => i !== index));
  }

  const buttonLabel = isSingle
    ? files.length > 0
      ? "Replace file"
      : "Choose file"
    : files.length > 0
      ? "Add another file"
      : "Choose files";

  return (
    <div
      className={cn(
        "space-y-3 rounded-2xl border p-4 transition-colors",
        files.length > 0 && "border-primary/30 bg-mint/40",
        invalid && "border-destructive",
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-start gap-2.5">
          {files.length > 0 && (
            <CheckCircle2
              className="mt-0.5 size-4 shrink-0 text-primary"
              aria-hidden
            />
          )}
          <div className="min-w-0 space-y-1">
            <p id={titleId} className="text-sm font-medium">
              {slot.label}
            </p>
            <p className="text-xs text-pretty text-muted-foreground">
              {slot.description}
            </p>
          </div>
        </div>
        <Badge variant={slot.required ? "secondary" : "outline"}>
          {slot.required ? "Required" : "Optional"}
        </Badge>
      </div>

      {invalid && (
        <p role="alert" className="text-xs font-medium text-destructive">
          {isSingle ? "Choose a file" : "Choose at least one file"} for this
          document.
        </p>
      )}

      {files.length > 0 && (
        <ul className="space-y-2">
          {files.map((file, index) => (
            <li
              key={`${file.name}-${file.size}-${index}`}
              className="flex items-center gap-3 rounded-xl border bg-background p-2 pr-3 text-sm"
            >
              <FileThumbnail file={file} />
              <span className="min-w-0 flex-1">
                <span className="block truncate">{file.name}</span>
                <span className="block text-xs text-muted-foreground">
                  {formatSize(file.size)}
                </span>
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon-xs"
                className="max-sm:size-11"
                disabled={disabled}
                aria-label={`Remove ${file.name}`}
                onClick={() => removeFile(index)}
              >
                <X />
              </Button>
            </li>
          ))}
        </ul>
      )}

      <input
        ref={inputRef}
        type="file"
        className="sr-only"
        tabIndex={-1}
        accept={ACCEPTED_FILE_INPUT}
        multiple={!isSingle}
        disabled={disabled}
        aria-labelledby={titleId}
        onChange={handleSelect}
      />
      {/* Files can be dropped anywhere on this strip, or chosen with the button. */}
      <div
        onDragOver={(event) => {
          event.preventDefault();
          if (!disabled && !full) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={handleDrop}
        className={cn(
          "flex flex-wrap items-center gap-3 rounded-xl border border-dashed px-3 py-2.5 transition-colors",
          dragging && "border-primary bg-mint",
        )}
      >
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="max-sm:h-11"
          disabled={disabled || full}
          onClick={() => inputRef.current?.click()}
        >
          <Upload data-icon="inline-start" />
          {buttonLabel}
        </Button>
        <span className="text-xs text-muted-foreground">
          {full ? "That is the most you can add." : "or drop it here"}
        </span>
      </div>
    </div>
  );
}
