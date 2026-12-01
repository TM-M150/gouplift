"use client";

import * as React from "react";
import Link from "next/link";
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { ExternalLink, LockKeyhole } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Textarea } from "@/components/ui/textarea";
import { useDocumentUpload } from "@/components/web/kyc/use-document-upload";
import {
  ImageField,
  KEEP,
  type ImageDraft,
} from "@/components/web/organization/profile/image-field";
import { ProfileNotice } from "@/components/web/organization/profile/profile-notice";
import {
  MAX_DESCRIPTION_LENGTH,
  organizationProfileSchema,
} from "@/lib/validations/organization-profile";
import { cn } from "@/lib/utils";

type Profile = NonNullable<
  ReturnType<
    typeof useQuery<
      typeof api.organizationProfile.getOrganizationProfileForEdit
    >
  >
>;

function ProfileSkeleton() {
  return (
    <div className="mx-auto w-full max-w-3xl space-y-4">
      <Skeleton className="h-64 w-full rounded-2xl" />
      <Skeleton className="h-72 w-full rounded-2xl" />
      <Skeleton className="h-64 w-full rounded-2xl" />
    </div>
  );
}

/**
 * Where an organization's owner or admin sets what donors see on its page: a
 * logo, a banner, a description and a website. Everything is shown the way the
 * public page shows it, and saved together.
 */
export function OrganizationProfileForm({ slug }: { slug: string }) {
  const profile = useQuery(
    api.organizationProfile.getOrganizationProfileForEdit,
    {
      slug,
    },
  );

  if (profile === undefined) return <ProfileSkeleton />;

  if (profile === null) {
    return (
      <p className="mx-auto w-full max-w-3xl text-sm text-muted-foreground">
        You need to be signed in as a member of this organization to see this
        page.
      </p>
    );
  }

  if (!profile.canEdit) {
    return (
      <Card className="mx-auto w-full max-w-3xl">
        <CardHeader>
          <div className="flex items-start gap-3">
            <LockKeyhole
              className="mt-1 size-5 text-muted-foreground"
              aria-hidden
            />
            <div className="space-y-1">
              <CardTitle>Only owners and admins can edit this</CardTitle>
              <CardDescription>
                Ask {profile.name}&apos;s owner or an admin to change the logo,
                banner, description or website.
              </CardDescription>
            </div>
          </div>
        </CardHeader>
        <CardFooter>
          <Link
            href={`/organizations/${profile.slug}`}
            className={buttonVariants({ variant: "outline" })}
          >
            View public page
          </Link>
        </CardFooter>
      </Card>
    );
  }

  // Keyed so that moving between organizations starts from a clean form.
  return <ProfileEditor key={profile._id} profile={profile} />;
}

function ProfileEditor({ profile }: { profile: Profile }) {
  const update = useMutation(api.organizationProfile.updateOrganizationProfile);
  const { upload, discard } = useDocumentUpload();

  // What has been typed, or null while the field is as saved: so after a save
  // the form simply follows what the server now holds.
  const [description, setDescription] = React.useState<string | null>(null);
  const [website, setWebsite] = React.useState<string | null>(null);
  const [logo, setLogo] = React.useState<ImageDraft>(KEEP);
  const [banner, setBanner] = React.useState<ImageDraft>(KEEP);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [websiteError, setWebsiteError] = React.useState<string | null>(null);
  const websiteRef = React.useRef<HTMLInputElement>(null);

  const descriptionValue = description ?? profile.description;
  const websiteValue = website ?? profile.website;
  const dirty =
    description !== null ||
    website !== null ||
    logo.kind !== "keep" ||
    banner.kind !== "keep";

  // A picture that was uploaded for a failed save and is then replaced or
  // cancelled is deleted; the server's clean-up would get it in a day anyway.
  function changeImage(
    current: ImageDraft,
    next: ImageDraft,
    set: (draft: ImageDraft) => void,
  ) {
    if (current.kind === "new" && next !== current) discard([current.file]);
    set(next);
  }

  function checkWebsite(value: string) {
    const parsed = organizationProfileSchema.shape.website.safeParse(value);
    const message = parsed.success
      ? null
      : (parsed.error.issues[0]?.message ?? null);
    setWebsiteError(message);
    return message === null;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (saving || !dirty) return;
    setError(null);

    const parsedDescription =
      organizationProfileSchema.shape.description.safeParse(descriptionValue);
    if (!parsedDescription.success) {
      setError(
        parsedDescription.error.issues[0]?.message ?? "Check the description.",
      );
      return;
    }
    if (website !== null && !checkWebsite(website)) {
      websiteRef.current?.focus();
      return;
    }

    setSaving(true);
    try {
      const logoChange =
        logo.kind === "new"
          ? { action: "set" as const, storageId: await upload(logo.file) }
          : logo.kind === "remove"
            ? { action: "remove" as const }
            : undefined;
      const bannerChange =
        banner.kind === "new"
          ? { action: "set" as const, storageId: await upload(banner.file) }
          : banner.kind === "remove"
            ? { action: "remove" as const }
            : undefined;

      await update({
        organizationId: profile._id as Id<"organizations">,
        // Only what was changed is sent. Blank takes the description away.
        description:
          description !== null ? (parsedDescription.data ?? "") : undefined,
        website: website !== null ? website : undefined,
        logo: logoChange,
        banner: bannerChange,
      });

      setDescription(null);
      setWebsite(null);
      setLogo(KEEP);
      setBanner(KEEP);
      setWebsiteError(null);
      toast.success("Profile saved. It's live on your public page.");
    } catch (err) {
      const message =
        err instanceof ConvexError
          ? String(err.data)
          : err instanceof Error
            ? err.message
            : "Something went wrong. Please try again.";
      setError(message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      noValidate
      className="mx-auto w-full max-w-3xl space-y-4"
    >
      {profile.notice && (
        <ProfileNotice
          organizationId={profile._id}
          notice={profile.notice}
        />
      )}

      <p className="text-sm text-muted-foreground">
        This is what donors see on {profile.name}&apos;s page and next to its
        fundraisers. The name and registration details were checked when you
        applied, so they can&apos;t be changed here. Changes go live as soon as
        you save.
      </p>

      <Card>
        <CardHeader>
          <CardTitle>Logo and banner</CardTitle>
          <CardDescription>
            A logo helps donors recognise you before they give.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-8">
          <ImageField
            kind="logo"
            title="Logo"
            help="A square picture works best, at least 256 by 256 pixels. JPG, PNG or WebP."
            organizationName={profile.name}
            currentUrl={profile.logoUrl}
            draft={logo}
            onChange={(next) => changeImage(logo, next, setLogo)}
            disabled={saving}
          />
          <ImageField
            kind="banner"
            title="Banner"
            help="A wide picture at least 1600 pixels across. The middle always shows; the edges are cropped on smaller screens."
            organizationName={profile.name}
            currentUrl={profile.heroImageUrl}
            draft={banner}
            onChange={(next) => changeImage(banner, next, setBanner)}
            disabled={saving}
          />
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>About</CardTitle>
          <CardDescription>
            In your own words: who you are and who you help.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          <div className="space-y-2">
            <Label htmlFor="profile-description">Description</Label>
            <Textarea
              id="profile-description"
              value={descriptionValue}
              onChange={(event) => setDescription(event.target.value)}
              rows={6}
              disabled={saving}
              aria-describedby="profile-description-count"
              className="min-h-32"
            />
            <p
              id="profile-description-count"
              className={cn(
                "text-right text-xs text-muted-foreground",
                descriptionValue.length > MAX_DESCRIPTION_LENGTH &&
                  "text-destructive",
              )}
            >
              {descriptionValue.length} / {MAX_DESCRIPTION_LENGTH}
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="profile-website">Website</Label>
            <Input
              ref={websiteRef}
              id="profile-website"
              type="text"
              inputMode="url"
              autoComplete="url"
              placeholder="https://yourorganization.org"
              value={websiteValue}
              onChange={(event) => {
                setWebsite(event.target.value);
                if (websiteError) setWebsiteError(null);
              }}
              onBlur={() => {
                if (website !== null) checkWebsite(website);
              }}
              disabled={saving}
              aria-invalid={websiteError ? true : undefined}
              aria-describedby={
                websiteError ? "profile-website-error" : undefined
              }
            />
            {websiteError && (
              <p
                id="profile-website-error"
                role="alert"
                className="text-sm text-destructive"
              >
                {websiteError}
              </p>
            )}
          </div>
        </CardContent>
      </Card>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" size="lg" disabled={!dirty || saving}>
          {saving ? "Saving…" : "Save changes"}
        </Button>
        <Link
          href={`/organizations/${profile.slug}`}
          className={buttonVariants({ variant: "outline", size: "lg" })}
        >
          <ExternalLink data-icon="inline-start" />
          View public page
        </Link>
      </div>
    </form>
  );
}
