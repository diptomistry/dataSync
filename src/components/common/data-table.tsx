"use client";

import {
  columnFilteringFeature,
  columnVisibilityFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_text,
  tableFeatures,
  useTable,
  type ColumnDef,
  type RowData,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowUpDown, ChevronLeft, ChevronRight, Columns3, Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { EmptyState } from "@/components/common/feedback";
import { Input } from "@/components/ui/input";

export const appTableFeatures = tableFeatures({
  columnFilteringFeature,
  columnVisibilityFeature,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSelectionFeature,
  rowSortingFeature,
  filteredRowModel: createFilteredRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortedRowModel: createSortedRowModel(),
  filterFns: { includesString: filterFn_includesString },
  sortFns: { alphanumeric: sortFn_alphanumeric, text: sortFn_text },
});

export type AppColumn<TData extends RowData> = ColumnDef<typeof appTableFeatures, TData>;

export function DataTable<TData extends RowData>({
  columns,
  data,
  isLoading = false,
  error = null,
  searchPlaceholder = "Search",
  manualPagination = false,
  pageCount,
  pageIndex = 0,
  pageSize = 10,
  onPageChange,
  sorting,
  onSortingChange,
  onSearchChange,
  searchValue,
  enableRowSelection = false,
  enableColumnFilters = false,
  emptyTitle = "Nothing to show",
  emptyDescription = "Records will appear here when they are available.",
  renderExpanded,
  getRowId,
}: {
  columns: AppColumn<TData>[];
  data: TData[];
  isLoading?: boolean;
  error?: string | null;
  searchPlaceholder?: string;
  manualPagination?: boolean;
  pageCount?: number;
  pageIndex?: number;
  pageSize?: number;
  onPageChange?: (pageIndex: number) => void;
  sorting?: SortingState;
  onSortingChange?: (sorting: SortingState) => void;
  onSearchChange?: (value: string) => void;
  searchValue?: string;
  enableRowSelection?: boolean;
  enableColumnFilters?: boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  renderExpanded?: (row: TData) => React.ReactNode;
  getRowId?: (row: TData, index: number) => string;
}) {
  const [globalFilter, setGlobalFilter] = useState("");
  const [localSorting, setLocalSorting] = useState<SortingState>([]);
  const [localPage, setLocalPage] = useState(0);
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const resolvedSorting = sorting ?? localSorting;
  const resolvedPage = manualPagination ? pageIndex : localPage;
  const tableColumns = useMemo(() => {
    if (!enableRowSelection && !renderExpanded) return columns;
    const leading: AppColumn<TData>[] = [];
    if (enableRowSelection) {
      leading.push({
        id: "select",
        header: ({ table }) => (
          <Checkbox
            checked={table.getIsAllRowsSelected()}
            onCheckedChange={() => table.toggleAllRowsSelected()}
            aria-label="Select all rows"
          />
        ),
        cell: ({ row }) => (
          <Checkbox
            checked={row.getIsSelected()}
            onCheckedChange={(checked) => row.toggleSelected(checked === true)}
            aria-label="Select row"
          />
        ),
        enableSorting: false,
        enableHiding: false,
      });
    }
    if (renderExpanded) {
      leading.push({
        id: "expand",
        header: "Details",
        enableSorting: false,
        enableHiding: false,
        cell: ({ row }) => (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={() => setExpanded((current) => ({ ...current, [row.id]: !current[row.id] }))}
          >
            {expanded[row.id] ? "Hide" : "View"}
          </Button>
        ),
      });
    }
    return [...leading, ...columns];
  }, [columns, enableRowSelection, expanded, renderExpanded]);

  const table = useTable({
    features: appTableFeatures,
    data: data as Record<string, unknown>[],
    columns: tableColumns as AppColumn<Record<string, unknown>>[],
    manualPagination,
    manualSorting: Boolean(onSortingChange),
    pageCount,
    enableRowSelection,
    getRowId: getRowId as ((row: Record<string, unknown>, index: number) => string) | undefined,
    state: {
      globalFilter: onSearchChange ? undefined : globalFilter,
      sorting: resolvedSorting,
      pagination: { pageIndex: resolvedPage, pageSize },
    },
    onGlobalFilterChange: setGlobalFilter,
    onSortingChange: (updater) => {
      const next = typeof updater === "function" ? updater(resolvedSorting) : updater;
      if (onSortingChange) onSortingChange(next);
      else setLocalSorting(next);
    },
    onPaginationChange: (updater) => {
      const next = typeof updater === "function" ? updater({ pageIndex: resolvedPage, pageSize }) : updater;
      if (onPageChange) onPageChange(next.pageIndex);
      else setLocalPage(next.pageIndex);
    },
    globalFilterFn: "includesString",
  });

  const rows = table.getRowModel().rows;

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <Input
          value={searchValue ?? globalFilter}
          onChange={(event) => {
            const value = event.target.value;
            if (onSearchChange) onSearchChange(value);
            else {
              setGlobalFilter(value);
              setLocalPage(0);
            }
          }}
          placeholder={searchPlaceholder}
          className="sm:max-w-xs"
          aria-label={searchPlaceholder}
        />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="outline" size="sm">
              <Columns3 className="h-4 w-4" />
              Columns
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            {table.getAllLeafColumns().map((column) =>
              column.getCanHide() ? (
                <DropdownMenuItem
                  key={column.id}
                  onSelect={(event) => {
                    event.preventDefault();
                    column.toggleVisibility();
                  }}
                >
                  <Checkbox checked={column.getIsVisible()} className="mr-2" aria-hidden />
                  {columnLabel(column.id, column.columnDef.header)}
                </DropdownMenuItem>
              ) : null,
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      <div className="overflow-x-auto rounded-xl border border-border bg-card">
        <table className="w-full min-w-[42rem] border-collapse text-sm">
          <thead className="bg-muted/70 text-left text-muted-foreground">
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id}>
                {group.headers.map((header) => (
                  <th key={header.id} className="px-3 py-2 font-medium">
                    {header.isPlaceholder ? null : header.column.getCanSort() ? (
                      <button
                        type="button"
                        className="inline-flex items-center gap-1"
                        onClick={header.column.getToggleSortingHandler()}
                      >
                        <table.FlexRender header={header} />
                        <ArrowUpDown className="h-3.5 w-3.5" />
                      </button>
                    ) : (
                      <table.FlexRender header={header} />
                    )}
                  </th>
                ))}
              </tr>
            ))}
            {enableColumnFilters ? (
              <tr>
                {table.getHeaderGroups()[0]?.headers.map((header) => (
                  <th key={`${header.id}-filter`} className="px-3 pb-2">
                    {header.column.getCanFilter() ? (
                      <Input
                        value={String(header.column.getFilterValue() ?? "")}
                        onChange={(event) => header.column.setFilterValue(event.target.value)}
                        placeholder="Filter"
                        className="h-8"
                        aria-label={`Filter ${header.column.id}`}
                      />
                    ) : null}
                  </th>
                ))}
              </tr>
            ) : null}
          </thead>
          <tbody>
            {isLoading ? (
              <tr>
                <td colSpan={table.getVisibleLeafColumns().length} className="px-3 py-10 text-center text-muted-foreground">
                  <div className="mx-auto flex max-w-sm flex-col items-center gap-3">
                    <Loader2 className="h-5 w-5 animate-spin text-primary" />
                    <div>
                      <p className="text-sm font-medium text-foreground">Loading records</p>
                      <p className="mt-1 text-xs text-muted-foreground">Fetching the next page of comparison results.</p>
                    </div>
                    <div className="w-full space-y-2">
                      <div className="h-2 animate-pulse rounded bg-muted" />
                      <div className="h-2 w-5/6 animate-pulse rounded bg-muted" />
                      <div className="h-2 w-4/6 animate-pulse rounded bg-muted" />
                    </div>
                  </div>
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={table.getVisibleLeafColumns().length} className="px-3 py-8 text-center text-destructive">
                  {error}
                </td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={table.getVisibleLeafColumns().length}>
                  <EmptyState title={emptyTitle} description={emptyDescription} />
                </td>
              </tr>
            ) : (
              rows.flatMap((row) => [
                <tr key={row.id} className="border-t border-border">
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-3 py-2 align-middle">
                      <table.FlexRender cell={cell} />
                    </td>
                  ))}
                </tr>,
                renderExpanded && expanded[row.id] ? (
                  <tr key={`${row.id}-expanded`} className="border-t border-border bg-muted/40">
                    <td colSpan={row.getVisibleCells().length} className="px-3 py-3">
                      {renderExpanded(row.original as TData)}
                    </td>
                  </tr>
                ) : null,
              ])
            )}
          </tbody>
        </table>
      </div>
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>
          Page {resolvedPage + 1} of {Math.max(table.getPageCount(), 1)}
        </span>
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => table.previousPage()} disabled={!table.getCanPreviousPage()}>
            <ChevronLeft className="h-4 w-4" />
            Previous
          </Button>
          <Button variant="outline" size="sm" onClick={() => table.nextPage()} disabled={!table.getCanNextPage()}>
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}

function columnLabel(id: string, header: unknown) {
  return typeof header === "string" ? header : id;
}
