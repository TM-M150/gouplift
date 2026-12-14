"use client";

import * as React from "react";
import { IconPencil } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { useDocumentUpload } from "@/components/web/kyc/use-document-upload";
import { DocumentUploadSlot } from "@/components/web/organization/document-upload-slot";
import {
  type KycDocumentSlot,
  type KycDocumentType,
} from "@gouplift/shared/kyc";

export type FilesBySlot = Partial<Record<KycDocumentType, File[]>>;

// The upload state both forms share: which files sit in which slot, which
// required slot to highlight, and uploading everything on submit.
export function useKycFiles(slots: KycDocumentSlot[]) {
  const { upload, discard } = useDocumentUpload();
  const [files, setFiles] = React.useState<FilesBySlot>({});
  const [missing, setMissing] = React.useState<ReadonlySet<KycDocumentType>>(
    new Set(),
  );

  function change(documentType: KycDocumentType, next: File[]) {
    discard((files[documentType] ?? []).filter((file) => !next.includes(file)));
    setFiles((previous) => ({ ...previous, [documentType]: next }));
    if (next.length > 0 && missing.has(documentType)) {
      const remaining = new Set(missing);
      remaining.delete(documentType);
      setMissing(remaining);
    }
  }

  // After the slots change (a passport has no back page), keep the files for
  // documents that are still asked for and drop the rest.
  function keepOnly(nextSlots: KycDocumentSlot[]) {
    const stillAsked = new Set(nextSlots.map((slot) => slot.documentType));
    discard(
      Object.entries(files)
        .filter(([type]) => !stillAsked.has(type as KycDocumentType))
        .flatMap(([, dropped]) => dropped ?? []),
    );
    setFiles((previous) => {
      const next: FilesBySlot = {};
      for (const type of stillAsked) {
        if (previous[type]) next[type] = previous[type];
      }
      return next;
    });
    setMissing(new Set());
  }

  /** The required slots with nothing in them. Also highlights them. */
  function findMissing(): KycDocumentSlot[] {
    const empty = slots.filter(
      (slot) => slot.required && !files[slot.documentType]?.length,
    );
    setMissing(new Set(empty.map((slot) => slot.documentType)));
    return empty;
  }

  async function uploadAll() {
    return await Promise.all(
      slots.flatMap((slot) =>
        (files[slot.documentType] ?? []).map(async (file) => ({
          documentType: slot.documentType,
          storageId: await upload(file),
          fileName: file.name,
        })),
      ),
    );
  }

  const count = Object.values(files).reduce(
    (total, chosen) => total + (chosen?.length ?? 0),
    0,
  );

  return { files, missing, count, change, keepOnly, findMissing, uploadAll };
}

/** The upload slots of a level, one under another. */
export function DocumentsSection({
  slots,
  files,
  missing,
  onChange,
  disabled,
}: {
  slots: KycDocumentSlot[];
  files: FilesBySlot;
  missing: ReadonlySet<KycDocumentType>;
  onChange: (documentType: KycDocumentType, next: File[]) => void;
  disabled: boolean;
}) {
  return (
    <div className="space-y-4">
      {slots.map((slot) => (
        <DocumentUploadSlot
          key={slot.documentType}
          slot={slot}
          files={files[slot.documentType] ?? []}
          onChange={(next) => onChange(slot.documentType, next)}
          disabled={disabled}
          invalid={missing.has(slot.documentType)}
        />
      ))}
      <p className="text-xs text-pretty text-muted-foreground">
        PDF, JPG, PNG or WebP, up to 10 MB each. They&apos;re only used to
        verify you and are never shown publicly.
      </p>
    </div>
  );
}

export interface SummaryRow {
  label: string;
  value: string;
}

/**
 * What the person has told us so far, so a wrong digit in an ID number is
 * caught here and not by a reviewer a few days later. Each group has a button
 * back to the step it came from.
 */
export function ReviewSummary({
  groups,
}: {
  groups: Array<{
    title: string;
    rows: SummaryRow[];
    onEdit: () => void;
  }>;
}) {
  return (
    <div className="space-y-4">
      {groups.map((group) => (
        <section
          key={group.title}
          aria-label={group.title}
          className="rounded-2xl border bg-muted/30 p-4"
        >
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-sm font-semibold">{group.title}</h3>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={group.onEdit}
              aria-label={`Change ${group.title.toLowerCase()}`}
            >
              <IconPencil data-icon="inline-start" aria-hidden />
              Change
            </Button>
          </div>
          <dl className="mt-2 divide-y text-sm">
            {group.rows.map((row) => (
              <div
                key={row.label}
                className="grid gap-0.5 py-2 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-3"
              >
                <dt className="text-muted-foreground">{row.label}</dt>
                <dd className="min-w-0 font-medium break-words">{row.value}</dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div>
  );
}
