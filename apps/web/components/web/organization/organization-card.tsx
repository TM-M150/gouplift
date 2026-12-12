import Link from "next/link";
import { BadgeCheck } from "lucide-react";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { getInitials } from "@gouplift/shared/text";

export interface OrganizationCardData {
  _id: string;
  slug: string;
  name: string;
  description: string | null;
  isVerified: boolean;
  logoUrl: string | null;
}

/**
 * An organization in the list: a white card on the pale green page. The link
 * sits on the name and stretches over the card, so a screen reader hears one
 * link for each organization.
 */
export function OrganizationCard({
  organization,
}: {
  organization: OrganizationCardData;
}) {
  return (
    <Card className="relative h-full gap-0 py-0 ring-primary/10 transition-shadow hover:shadow-lg has-[a:focus-visible]:outline-2 has-[a:focus-visible]:outline-offset-2 has-[a:focus-visible]:outline-primary">
      <CardContent className="space-y-4 p-5">
        <div className="flex items-center gap-4">
          {/* Plain Avatar (not next/image): logoUrl can be any host,
              which next.config's remotePatterns wouldn't allow. */}
          <Avatar className="size-14 bg-white ring-1 ring-primary/10">
            {organization.logoUrl && (
              <AvatarImage
                src={organization.logoUrl}
                alt=""
                className="object-contain p-1"
              />
            )}
            <AvatarFallback className="bg-primary font-semibold text-secondary">
              {getInitials(organization.name)}
            </AvatarFallback>
          </Avatar>

          <div className="min-w-0 space-y-1.5">
            <h2 className="line-clamp-2 text-lg font-semibold leading-snug tracking-tight text-primary">
              <Link
                href={`/organizations/${organization.slug}`}
                className="outline-none after:absolute after:inset-0 after:content-['']"
              >
                {organization.name}
              </Link>
            </h2>
            {organization.isVerified && (
              <Badge className="h-6 border-0 bg-secondary px-2.5 text-primary">
                <BadgeCheck />
                Verified
              </Badge>
            )}
          </div>
        </div>

        <p className="line-clamp-3 text-sm leading-relaxed text-primary/70">
          {organization.description ?? "No description yet."}
        </p>
      </CardContent>
    </Card>
  );
}

export function OrganizationCardSkeleton() {
  return (
    <Card className="h-full gap-0 py-0 ring-primary/10">
      <CardContent className="space-y-4 p-5">
        <div className="flex items-center gap-4">
          <Skeleton className="size-14 rounded-full bg-primary/10" />
          <Skeleton className="h-6 w-1/2 bg-primary/10" />
        </div>
        <div className="space-y-2">
          <Skeleton className="h-4 w-full bg-primary/10" />
          <Skeleton className="h-4 w-3/4 bg-primary/10" />
        </div>
      </CardContent>
    </Card>
  );
}
