"use client";

import * as React from "react";
import { useMutation, useQuery } from "convex/react";
import { toast } from "sonner";
import { api } from "@gouplift/backend/api";
import { Bell } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { errorMessage } from "@/components/web/admin/utils";
import { CardHeading } from "./card-heading";

export type NotificationChoice = "comments" | "donations";

export interface NotificationSettingsViewProps {
  /** Undefined while loading. */
  commentEmails: boolean | undefined;
  donationEmails: boolean | undefined;
  /** The choice being saved, if any. */
  pending: NotificationChoice | null;
  onChange: (choice: NotificationChoice, enabled: boolean) => void;
}

function ChoiceRow({
  title,
  hint,
  checked,
  disabled,
  onChange,
}: {
  title: string;
  hint: string;
  /** Undefined while loading. */
  checked: boolean | undefined;
  disabled: boolean;
  onChange: (enabled: boolean) => void;
}) {
  const labelId = React.useId();
  const hintId = React.useId();

  if (checked === undefined) return <Skeleton className="h-12 w-full" />;

  return (
    <div className="flex items-start justify-between gap-4">
      <div className="space-y-1 text-sm">
        <p id={labelId} className="font-medium">
          {title}
        </p>
        <p id={hintId} className="text-muted-foreground">
          {hint}
        </p>
      </div>
      <Switch
        checked={checked}
        disabled={disabled}
        onCheckedChange={onChange}
        aria-labelledby={labelId}
        aria-describedby={hintId}
        // The tap area grows to 48px tall on touch screens; the switch does not.
        className="mt-0.5 pointer-coarse:after:-inset-y-3.5"
      />
    </div>
  );
}

/** The words and the switches, apart from Convex. */
export function NotificationSettingsView({
  commentEmails,
  donationEmails,
  pending,
  onChange,
}: NotificationSettingsViewProps) {
  return (
    <Card>
      <CardHeading
        icon={Bell}
        title="Email notifications"
        description="Choose which emails about your fundraisers you get."
      />
      <CardContent className="space-y-6">
        <ChoiceRow
          title="Email me when someone donates to my fundraisers"
          hint="One email for each donation, with the amount and how much you have raised so far. It names the donor only if they chose to be named. This includes organizations you own."
          checked={donationEmails}
          disabled={pending === "donations"}
          onChange={(enabled) => onChange("donations", enabled)}
        />
        <ChoiceRow
          title="Email me when donors comment on my fundraisers"
          hint="At most one email a day for each fundraiser, saying how many new comments there are and linking to them. It never includes the comments themselves."
          checked={commentEmails}
          disabled={pending === "comments"}
          onChange={(enabled) => onChange("comments", enabled)}
        />
      </CardContent>
    </Card>
  );
}

const SAVED: Record<NotificationChoice, [on: string, off: string]> = {
  donations: [
    "You'll get an email for each donation.",
    "You won't get emails about donations.",
  ],
  comments: [
    "You'll get emails about new comments.",
    "You won't get emails about new comments.",
  ],
};

/** The settings card, wired to Convex. */
export function NotificationSettingsCard() {
  const profile = useQuery(api.users.getCurrentUserProfile);
  const setCommentEmails = useMutation(api.users.setCommentEmails);
  const setDonationEmails = useMutation(api.users.setDonationEmails);
  const [pending, setPending] = React.useState<NotificationChoice | null>(null);

  async function handleChange(choice: NotificationChoice, enabled: boolean) {
    setPending(choice);
    try {
      // The switch follows the saved value, which updates by itself.
      if (choice === "donations") await setDonationEmails({ enabled });
      else await setCommentEmails({ enabled });
      toast.success(SAVED[choice][enabled ? 0 : 1]);
    } catch (err) {
      toast.error("Couldn't save that", { description: errorMessage(err) });
    } finally {
      setPending(null);
    }
  }

  return (
    <NotificationSettingsView
      commentEmails={profile ? profile.commentEmails : undefined}
      donationEmails={profile ? profile.donationEmails : undefined}
      pending={pending}
      onChange={handleChange}
    />
  );
}
