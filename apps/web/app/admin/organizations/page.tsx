"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "convex/react";
import { api } from "@gouplift/backend/api";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { QuietBoundary } from "@/components/web/quiet-boundary";
import { ReportedOrganizationsQueue } from "@/components/web/admin/organization-reports";
import { SuspendedOrganizationsQueue } from "@/components/web/admin/organization-suspension";
import { formatDate } from "@/components/web/admin/utils";
import { ORGANIZATION_REQUIREMENTS } from "@gouplift/shared/organization-verification";

type QueueStatus = "PENDING_REVIEW" | "VERIFIED" | "REJECTED";

const TABS: Array<{ value: QueueStatus; label: string; empty: string }> = [
  {
    value: "PENDING_REVIEW",
    label: "Pending",
    empty: "Nothing is waiting for review.",
  },
  {
    value: "VERIFIED",
    label: "Verified",
    empty: "No verified organizations yet.",
  },
  { value: "REJECTED", label: "Rejected", empty: "No rejected organizations." },
];

function OrganizationQueue({
  status,
  empty,
}: {
  status: QueueStatus;
  empty: string;
}) {
  const organizations = useQuery(api.admin.listOrganizationsForReview, {
    status,
  });

  if (organizations === undefined) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  if (organizations.length === 0) {
    return <p className="py-8 text-sm text-muted-foreground">{empty}</p>;
  }

  return (
    <div className="rounded-xl border bg-background">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Organization</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Registration no.</TableHead>
            <TableHead>Registered by</TableHead>
            <TableHead>Submitted</TableHead>
            <TableHead>Documents</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {organizations.map((org) => (
            <TableRow key={org._id}>
              <TableCell className="font-medium">
                <div className="flex flex-wrap items-center gap-2">
                  {org.name}
                  {status === "PENDING_REVIEW" && org.escalated && (
                    <Badge variant="outline">With the MLRO</Badge>
                  )}
                  {status === "PENDING_REVIEW" &&
                    !org.escalated &&
                    org.needsMlro && (
                      <Badge variant="outline">Needs the MLRO</Badge>
                    )}
                </div>
              </TableCell>
              <TableCell>
                {org.organizationType
                  ? ORGANIZATION_REQUIREMENTS[org.organizationType].label
                  : "—"}
              </TableCell>
              <TableCell>{org.registrationNumber ?? "—"}</TableCell>
              <TableCell>{org.ownerName ?? "—"}</TableCell>
              <TableCell>{formatDate(org.submittedAt)}</TableCell>
              <TableCell>
                {org.approvedCount}/{org.documentCount} approved
                {org.replacementCount > 0 &&
                  ` · ${org.replacementCount} to replace`}
              </TableCell>
              <TableCell className="text-right">
                <Link
                  href={`/admin/organizations/${org._id}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Review
                </Link>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

// Verified organizations whose website, logo or banner changed and that no one
// on staff has looked at yet. Looking at one (or clearing something from it)
// takes it off this list.
function ChangedPagesQueue() {
  const organizations = useQuery(api.admin.listOrganizationsWithChangedPages);

  if (organizations === undefined) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-10 w-full" />
        <Skeleton className="h-10 w-full" />
      </div>
    );
  }

  if (organizations.length === 0) {
    return (
      <p className="py-8 text-sm text-muted-foreground">
        No public pages have changed since they were last checked.
      </p>
    );
  }

  return (
    <div className="rounded-xl border bg-background">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Organization</TableHead>
            <TableHead>Registered by</TableHead>
            <TableHead>Changed</TableHead>
            <TableHead>What changed</TableHead>
            <TableHead>
              <span className="sr-only">Actions</span>
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {organizations.map((org) => (
            <TableRow key={org._id}>
              <TableCell className="font-medium">{org.name}</TableCell>
              <TableCell>{org.ownerName ?? "—"}</TableCell>
              <TableCell>{formatDate(org.changedAt)}</TableCell>
              <TableCell className="max-w-sm whitespace-normal [overflow-wrap:anywhere]">
                {org.changes.length === 0 ? (
                  "—"
                ) : (
                  <ul className="space-y-1">
                    {org.changes.map((change, index) => (
                      <li key={index}>{change}</li>
                    ))}
                  </ul>
                )}
              </TableCell>
              <TableCell className="text-right">
                <Link
                  href={`/admin/organizations/${org._id}`}
                  className={buttonVariants({ variant: "outline", size: "sm" })}
                >
                  Review
                </Link>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

export default function AdminOrganizationsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  // The overview links straight to the lists of changed pages and reports.
  const { tab } = React.use(searchParams);
  const firstTab =
    tab === "changed"
      ? "CHANGED"
      : tab === "reported"
        ? "REPORTED"
        : tab === "suspended"
          ? "SUSPENDED"
          : "PENDING_REVIEW";

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold">Organization verification</h1>
        <p className="text-sm text-muted-foreground">
          Review the documents each organization uploaded, then verify or reject
          it. Verified organizations whose page changed show under Changed
          pages, ones people have reported under Reported, and ones taken down
          under Suspended.
        </p>
      </div>

      <Tabs defaultValue={firstTab}>
        <div className="overflow-x-auto">
          <TabsList>
            {TABS.map((tab) => (
              <TabsTrigger key={tab.value} value={tab.value}>
                {tab.label}
              </TabsTrigger>
            ))}
            <TabsTrigger value="CHANGED">Changed pages</TabsTrigger>
            <TabsTrigger value="REPORTED">Reported</TabsTrigger>
            <TabsTrigger value="SUSPENDED">Suspended</TabsTrigger>
          </TabsList>
        </div>
        {TABS.map((tab) => (
          <TabsContent key={tab.value} value={tab.value}>
            <OrganizationQueue status={tab.value} empty={tab.empty} />
          </TabsContent>
        ))}
        <TabsContent value="CHANGED">
          <ChangedPagesQueue />
        </TabsContent>
        <TabsContent value="REPORTED">
          <QuietBoundary>
            <ReportedOrganizationsQueue />
          </QuietBoundary>
        </TabsContent>
        <TabsContent value="SUSPENDED">
          <QuietBoundary>
            <SuspendedOrganizationsQueue />
          </QuietBoundary>
        </TabsContent>
      </Tabs>
    </div>
  );
}
