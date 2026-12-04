"use client";

import * as React from "react";
import Link from "next/link";
import {
  IconChevronDown,
  IconChevronLeft,
  IconChevronRight,
  IconChevronsLeft,
  IconChevronsRight,
  IconCircleCheckFilled,
  IconDotsVertical,
  IconLoader,
  IconPlus,
  IconSearch,
} from "@tabler/icons-react";
import { Heart } from "lucide-react";
import {
  columnFilteringFeature,
  columnVisibilityFeature,
  createColumnHelper,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  rowPaginationFeature,
  rowSortingFeature,
  tableFeatures,
  useTable,
  type ColumnFiltersState,
  type ColumnVisibilityState,
  type SortingState,
} from "@tanstack/react-table";
import { useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Id } from "@/convex/_generated/dataModel";
import { z } from "zod";

import { Badge } from "@/components/ui/badge";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const features = tableFeatures({
  columnFilteringFeature,
  columnVisibilityFeature,
  rowPaginationFeature,
  rowSortingFeature,
  // The search box needs its filter registered here, or it matches nothing.
  filterFns: { includesString: filterFn_includesString },
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortedRowModel: createSortedRowModel(),
});

export const schema = z.object({
  id: z.string(),
  title: z.string(),
  type: z.string(),
  status: z.string(),
  goalAmount: z.number(),
  amountRaised: z.number(),
  donorCount: z.number(),
  currency: z.string(),
});

type Fundraiser = z.infer<typeof schema>;

const columnHelper = createColumnHelper<typeof features, Fundraiser>();

function formatKES(amount: number) {
  return new Intl.NumberFormat("en-KE", {
    style: "currency",
    currency: "KES",
    maximumFractionDigits: 0,
  }).format(amount);
}

const AMBER = "border-amber-300 bg-amber-100 text-amber-900";
const RED = "border-red-300 bg-red-100 text-red-900";
const QUIET = "border-primary/20 text-muted-foreground";

function StatusBadge({ status }: { status: string }) {
  const config: Record<
    string,
    { label: string; className: string; icon?: React.ReactNode }
  > = {
    ACTIVE: {
      label: "Active",
      className: "border-transparent bg-mint text-primary",
      icon: <IconCircleCheckFilled className="size-3.5 fill-primary" />,
    },
    DRAFT: { label: "Draft", className: QUIET },
    COMPLETED: {
      label: "Completed",
      className: "border-transparent bg-primary text-primary-foreground",
      icon: <IconCircleCheckFilled className="size-3.5 fill-secondary" />,
    },
    PAUSED: {
      label: "Paused",
      className: AMBER,
      icon: <IconLoader className="size-3.5" />,
    },
    PENDING_REVIEW: { label: "Pending review", className: AMBER },
    CANCELLED: { label: "Cancelled", className: RED },
    REJECTED: { label: "Rejected", className: RED },
    EXPIRED: { label: "Expired", className: QUIET },
  };

  const item = config[status] ?? {
    label: status,
    className: "text-muted-foreground",
  };

  return (
    <Badge variant="outline" className={`gap-1 px-1.5 ${item.className}`}>
      {item.icon}
      {item.label}
    </Badge>
  );
}

function formatType(type: string) {
  return type
    .replaceAll("_", " ")
    .toLowerCase()
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const columns = columnHelper.columns([
  columnHelper.accessor("title", {
    header: "Fundraiser",
    cell: ({ row }) => (
      <div className="flex flex-col items-start gap-0.5">
        <span className="line-clamp-1 max-w-[140px] font-medium text-primary @[760px]/table:max-w-[240px] @[900px]/table:max-w-[280px]">
          {row.original.title}
        </span>
        <span className="text-xs text-muted-foreground">
          {formatType(row.original.type)}
        </span>
        {/* The Status column is hidden on phones, so it moves under the name. */}
        <span className="mt-1 @md/table:hidden">
          <StatusBadge status={row.original.status} />
        </span>
      </div>
    ),
    enableHiding: false,
  }),
  columnHelper.accessor("status", {
    header: "Status",
    cell: ({ row }) => <StatusBadge status={row.original.status} />,
  }),
  columnHelper.accessor("goalAmount", {
    header: () => <div className="text-right">Goal</div>,
    cell: ({ row }) => (
      <div className="text-right tabular-nums">
        {formatKES(row.original.goalAmount)}
      </div>
    ),
  }),
  columnHelper.accessor("amountRaised", {
    header: () => <div className="text-right">Raised</div>,
    cell: ({ row }) => {
      const progress =
        row.original.goalAmount > 0
          ? Math.min(
              100,
              Math.round(
                (row.original.amountRaised / row.original.goalAmount) * 100,
              ),
            )
          : 0;

      return (
        <div className="flex flex-col items-end gap-1">
          <span className="font-medium tabular-nums">
            {formatKES(row.original.amountRaised)}
          </span>
          <div className="flex items-center gap-2">
            <div className="h-1.5 w-16 overflow-hidden rounded-full bg-primary/10">
              <div
                className="h-full rounded-full bg-primary"
                style={{ width: `${progress}%` }}
              />
            </div>
            <span className="w-8 text-xs tabular-nums text-muted-foreground">
              {progress}%
            </span>
          </div>
        </div>
      );
    },
  }),
  columnHelper.accessor("donorCount", {
    header: () => <div className="text-right">Donations</div>,
    cell: ({ row }) => (
      <div className="text-right tabular-nums">
        {row.original.donorCount.toLocaleString()}
      </div>
    ),
  }),
  columnHelper.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    enableHiding: false,
    cell: () => (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="size-8 data-[state=open]:bg-muted"
            />
          }
        >
          <IconDotsVertical className="size-4" />
          <span className="sr-only">Open menu</span>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem>View</DropdownMenuItem>
          <DropdownMenuItem>Edit</DropdownMenuItem>
          <DropdownMenuItem>Share</DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive">
            Pause
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    ),
  }),
]);

// What the Columns menu calls each column.
const COLUMN_LABELS: Record<string, string> = {
  status: "Status",
  goalAmount: "Goal",
  amountRaised: "Raised",
  donorCount: "Donations",
};

// Phones get the name and the amount raised; the rest appears as there is room.
const SHOW_FROM: Record<string, string> = {
  status: "hidden @md/table:table-cell",
  goalAmount: "hidden @[760px]/table:table-cell",
  donorCount: "hidden @[760px]/table:table-cell",
};

interface DataTableProps {
  organizationId: string;
}

export function DataTable({ organizationId }: DataTableProps) {
  const fundraisers = useQuery(
    api.organizations.listFundraisersByOrganization,
    {
      organizationId: organizationId as Id<"organizations">,
    },
  );

  const data: Fundraiser[] = fundraisers ?? [];
  const isLoading = fundraisers === undefined;

  const [sorting, setSorting] = React.useState<SortingState>([]);
  const [columnFilters, setColumnFilters] = React.useState<ColumnFiltersState>(
    [],
  );
  const [columnVisibility, setColumnVisibility] =
    React.useState<ColumnVisibilityState>({});
  const [pagination, setPagination] = React.useState({
    pageIndex: 0,
    pageSize: 10,
  });

  const table = useTable({
    data,
    columns,
    features,
    state: {
      sorting,
      columnFilters,
      columnVisibility,
      pagination,
    },
    onSortingChange: setSorting,
    onColumnFiltersChange: setColumnFilters,
    onColumnVisibilityChange: setColumnVisibility,
    onPaginationChange: setPagination,
    getRowId: (row) => row.id,
  });

  const pageSize = table.state.pagination?.pageSize ?? 10;
  const pageIndex = table.state.pagination?.pageIndex ?? 0;
  const pageCount = Math.max(table.getPageCount(), 1);

  const newFundraiserHref = `/fundraiser-form?organizationId=${organizationId}`;

  if (!isLoading && data.length === 0) {
    return (
      <section
        aria-labelledby="fundraisers-heading"
        className="overflow-hidden rounded-3xl bg-card shadow-sm ring-1 ring-primary/10"
      >
        <h2
          id="fundraisers-heading"
          className="p-4 text-lg font-semibold tracking-tight text-primary @xl/table:p-5"
        >
          Your fundraisers
        </h2>
        <div className="flex flex-col items-center gap-4 px-6 pt-4 pb-12 text-center">
          <span className="flex size-12 items-center justify-center rounded-2xl bg-mint text-primary">
            <Heart className="size-5" aria-hidden />
          </span>
          <div className="space-y-1">
            <p className="font-medium text-primary">No fundraisers yet</p>
            <p className="text-sm text-muted-foreground">
              Start one and share it with the people who want to help.
            </p>
          </div>
          <Link
            href={newFundraiserHref}
            className={buttonVariants({ size: "lg" })}
          >
            <IconPlus className="size-4" />
            New fundraiser
          </Link>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-labelledby="fundraisers-heading"
      className="@container/table overflow-hidden rounded-3xl bg-card shadow-sm ring-1 ring-primary/10"
    >
      {/* Toolbar */}
      <div className="flex flex-col gap-3 p-4 @xl/table:flex-row @xl/table:items-center @xl/table:justify-between @xl/table:p-5">
        <h2
          id="fundraisers-heading"
          className="text-lg font-semibold tracking-tight text-primary"
        >
          Your fundraisers
        </h2>

        <div className="flex items-center gap-2">
          <div className="relative flex-1 @xl/table:w-64 @xl/table:flex-none">
            <IconSearch
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
            />
            <Input
              aria-label="Search fundraisers"
              placeholder="Search fundraisers..."
              value={
                (table.getColumn("title")?.getFilterValue() as string) ?? ""
              }
              onChange={(event) =>
                table.getColumn("title")?.setFilterValue(event.target.value)
              }
              className="h-9 w-full pl-9"
            />
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="outline"
                  size="sm"
                  className="hidden h-9 @xl/table:inline-flex"
                />
              }
            >
              Columns
              <IconChevronDown className="ml-1 size-4" />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {table
                .getAllColumns()
                .filter((column) => column.getCanHide())
                .map((column) => (
                  <DropdownMenuCheckboxItem
                    key={column.id}
                    checked={column.getIsVisible()}
                    onCheckedChange={(value) =>
                      column.toggleVisibility(!!value)
                    }
                  >
                    {COLUMN_LABELS[column.id] ?? column.id}
                  </DropdownMenuCheckboxItem>
                ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      {/* Table */}
      <Table>
        <TableHeader className="sticky top-0 z-10 bg-mint/60">
          {table.getHeaderGroups().map((headerGroup) => (
            <TableRow key={headerGroup.id}>
              {headerGroup.headers.map((header) => (
                <TableHead
                  key={header.id}
                  colSpan={header.colSpan}
                  className={`text-primary ${SHOW_FROM[header.column.id] ?? ""}`}
                >
                  {header.isPlaceholder ? null : (
                    <table.FlexRender header={header} />
                  )}
                </TableHead>
              ))}
            </TableRow>
          ))}
        </TableHeader>
        <TableBody>
          {isLoading ? (
            [0, 1, 2].map((i) => (
              <TableRow key={i}>
                <TableCell colSpan={columns.length}>
                  {i === 0 && (
                    <span className="sr-only">Loading fundraisers</span>
                  )}
                  <Skeleton className="h-10 w-full bg-primary/10" />
                </TableCell>
              </TableRow>
            ))
          ) : table.getRowModel().rows?.length ? (
            table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell
                    key={cell.id}
                    className={SHOW_FROM[cell.column.id] ?? ""}
                  >
                    <table.FlexRender cell={cell} />
                  </TableCell>
                ))}
              </TableRow>
            ))
          ) : (
            <TableRow>
              <TableCell
                colSpan={columns.length}
                className="h-24 text-center text-muted-foreground"
              >
                No fundraisers match your search.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      {/* Pagination: only once there is more than the smallest page to turn */}
      {data.length > 5 && (
        <div className="flex items-center justify-between border-t border-primary/10 p-4 @xl/table:justify-end @xl/table:gap-8 @xl/table:px-5">
          <div className="hidden items-center gap-2 @2xl/table:flex">
            <Label htmlFor="rows-per-page" className="text-sm font-medium">
              Rows per page
            </Label>
            <Select
              value={`${pageSize}`}
              onValueChange={(value) => {
                table.setPageSize(Number(value));
              }}
            >
              <SelectTrigger className="h-8 w-[70px]" id="rows-per-page">
                <SelectValue placeholder={pageSize} />
              </SelectTrigger>
              <SelectContent side="top">
                {[5, 10, 20, 30, 40, 50].map((size) => (
                  <SelectItem key={size} value={`${size}`}>
                    {size}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="flex w-fit items-center justify-center text-sm font-medium">
            Page {pageIndex + 1} of {pageCount}
          </div>
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              className="hidden size-8 @2xl/table:flex"
              size="icon"
              onClick={() => table.setPageIndex(0)}
              disabled={!table.getCanPreviousPage()}
            >
              <span className="sr-only">Go to first page</span>
              <IconChevronsLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              className="size-8"
              size="icon"
              onClick={() => table.previousPage()}
              disabled={!table.getCanPreviousPage()}
            >
              <span className="sr-only">Go to previous page</span>
              <IconChevronLeft className="size-4" />
            </Button>
            <Button
              variant="outline"
              className="size-8"
              size="icon"
              onClick={() => table.nextPage()}
              disabled={!table.getCanNextPage()}
            >
              <span className="sr-only">Go to next page</span>
              <IconChevronRight className="size-4" />
            </Button>
            <Button
              variant="outline"
              className="hidden size-8 @2xl/table:flex"
              size="icon"
              onClick={() => table.setPageIndex(pageCount - 1)}
              disabled={!table.getCanNextPage()}
            >
              <span className="sr-only">Go to last page</span>
              <IconChevronsRight className="size-4" />
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
