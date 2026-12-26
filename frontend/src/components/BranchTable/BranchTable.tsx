import { useCallback, useMemo, useState, type ReactNode } from "react";

import {
  columnVisibilityFeature,
  createColumnHelper,
  createSortedRowModel,
  flexRender,
  rowSelectionFeature,
  rowSortingFeature,
  sortFn_alphanumeric,
  sortFn_basic,
  tableFeatures,
  useTable,
  type ColumnDef,
  type Row,
  type RowSelectionState,
  type SortingState,
} from "@tanstack/react-table";
import { ArrowUpDown, Clock, GitBranch, Search, Trash2 } from "lucide-react";

import { DeleteBranchesDialog } from "@/components/BranchTable/DeleteBranchesDialog";
import { getBranchDeletionBlockReason } from "@/components/BranchTable/deletionGuards";
import { PrStatusPill } from "@/components/BranchTable/PrStatusPill";
import { WorktreeBadge } from "@/components/BranchTable/WorktreeBadge";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import type { BranchInfo, DeleteBranchRequest, PrStatus } from "@/types/ipc";

export type BranchFilter = "all" | "active" | "merged" | "gone" | "stale";

export interface BranchTableProps {
  branches: BranchInfo[];
  prStatuses: PrStatus[];
  showPrBadges: boolean;
  selectedBranchName: string | null;
  onSelectBranch: (branchName: string) => void;
  onDeleteBranches?: (requests: DeleteBranchRequest[]) => Promise<void>;
  renderSessions?: (branch: BranchInfo) => ReactNode;
}

const features = tableFeatures({
  columnVisibilityFeature,
  rowSortingFeature,
  rowSelectionFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns: {
    alphanumeric: sortFn_alphanumeric,
    basic: sortFn_basic,
  },
});

const columnHelper = createColumnHelper<typeof features, BranchInfo>();

function SelectCell({ row }: { row: Row<typeof features, BranchInfo> }) {
  const branch = row.original;
  const blockReason = getBranchDeletionBlockReason(branch);
  const checkbox = (
    <Checkbox
      aria-label={`Select branch ${branch.name}`}
      checked={row.getIsSelected()}
      disabled={blockReason !== null}
      onClick={(event) => {
        event.stopPropagation();
      }}
      onCheckedChange={(value) => {
        row.toggleSelected(Boolean(value));
      }}
    />
  );

  if (!blockReason) {
    return checkbox;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">{checkbox}</span>
      </TooltipTrigger>
      <TooltipContent>{blockReason}</TooltipContent>
    </Tooltip>
  );
}

function BranchNameCell({ branch }: { branch: BranchInfo }) {
  return (
    <div className="flex min-w-[220px] flex-wrap items-center gap-1.5">
      <div className="flex items-center gap-1.5 whitespace-nowrap">
        <GitBranch className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="font-mono text-xs font-medium text-foreground">{branch.name}</span>
      </div>
      {branch.isCurrent && (
        <Badge variant="default" className="px-1.5 py-0 text-[10px] leading-4">
          HEAD
        </Badge>
      )}
      {branch.isBase && (
        <Badge variant="secondary" className="px-1.5 py-0 text-[10px] leading-4">
          base
        </Badge>
      )}
      {branch.worktreePath && (
        <WorktreeBadge
          path={branch.worktreePath}
          dirty={branch.worktreeDirty}
          uncommittedCount={branch.uncommittedCount}
        />
      )}
    </div>
  );
}

function BranchStatusCell({ branch }: { branch: BranchInfo }) {
  return (
    <div className="flex items-center gap-1.5">
      <Badge
        variant={
          branch.status === "merged"
            ? "clean"
            : branch.status === "gone"
              ? "destructive"
              : "secondary"
        }
        className="px-2 py-0 text-[10px] leading-4 capitalize"
      >
        {branch.status}
      </Badge>
      {branch.isStale && (
        <Badge variant="dirty" className="gap-1 px-1.5 py-0 text-[10px] leading-4">
          <Clock className="size-2.5" aria-hidden="true" />
          Stale
        </Badge>
      )}
    </div>
  );
}

function TrackingCell({ branch }: { branch: BranchInfo }) {
  if (!branch.upstream) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }
  return (
    <div className="flex items-center gap-1.5 font-mono text-[11px] text-muted-foreground">
      <span className="truncate">{branch.upstream}</span>
      {branch.upstreamGone ? (
        <span className="text-destructive">[gone]</span>
      ) : (
        (branch.ahead > 0 || branch.behind > 0) && (
          <span>
            +{branch.ahead}/-{branch.behind}
          </span>
        )
      )}
    </div>
  );
}

function PrCell({ pr }: { pr: PrStatus | undefined }) {
  if (!pr) {
    return <span className="text-xs text-muted-foreground">—</span>;
  }
  return <PrStatusPill pr={pr} />;
}

function LastCommitCell({ branch }: { branch: BranchInfo }) {
  return (
    <div className="min-w-0">
      <p className="truncate text-xs text-foreground">{branch.lastCommitSubject}</p>
      <p className="mt-0.5 font-mono text-[10px] text-muted-foreground">
        {branch.lastCommitSha.slice(0, 7)} · {branch.lastCommitDate}
      </p>
    </div>
  );
}

function ActionsCell({
  branch,
  onRequestDelete,
}: {
  branch: BranchInfo;
  onRequestDelete: (branch: BranchInfo) => void;
}) {
  const blockReason = getBranchDeletionBlockReason(branch);
  const button = (
    <Button
      variant="ghost"
      size="icon"
      className="size-7 text-muted-foreground hover:text-destructive"
      aria-label={`Delete branch ${branch.name}`}
      disabled={blockReason !== null}
      onClick={(event) => {
        event.stopPropagation();
        onRequestDelete(branch);
      }}
    >
      <Trash2 className="size-3.5" aria-hidden="true" />
    </Button>
  );
  if (!blockReason) {
    return button;
  }
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="inline-flex">{button}</span>
      </TooltipTrigger>
      <TooltipContent>{blockReason}</TooltipContent>
    </Tooltip>
  );
}

function buildColumns(
  prByBranch: Map<string, PrStatus>,
  showPrBadges: boolean,
  onRequestDelete: ((branch: BranchInfo) => void) | undefined,
  renderSessions: ((branch: BranchInfo) => ReactNode) | undefined,
): ColumnDef<typeof features, BranchInfo>[] {
  const selectCol = columnHelper.display({
    id: "select",
    header: () => <SelectHeader />,
    cell: ({ row }) => <SelectCell row={row} />,
  });

  const nameCol: ColumnDef<typeof features, BranchInfo> = {
    id: "name",
    accessorFn: (row) => row.name,
    header: "Branch",
    sortFn: "alphanumeric",
    cell: ({ row }) => <BranchNameCell branch={row.original} />,
  };

  const statusCol: ColumnDef<typeof features, BranchInfo> = {
    id: "status",
    accessorFn: (row) => row.status,
    header: "Status",
    sortFn: "alphanumeric",
    cell: ({ row }) => <BranchStatusCell branch={row.original} />,
  };

  const trackingCol = columnHelper.display({
    id: "tracking",
    header: "Tracking",
    cell: ({ row }) => <TrackingCell branch={row.original} />,
  });

  const prCol = columnHelper.display({
    id: "pr",
    header: "PR",
    cell: ({ row }) => <PrCell pr={prByBranch.get(row.original.name)} />,
  });

  const sessionsCol = columnHelper.display({
    id: "sessions",
    header: "AI Sessions",
    cell: ({ row }) => (renderSessions ? renderSessions(row.original) : null),
  });

  const lastCommitCol: ColumnDef<typeof features, BranchInfo> = {
    id: "lastCommitTimestamp",
    accessorFn: (row) => row.lastCommitTimestamp,
    header: "Last Commit",
    sortFn: "basic",
    cell: ({ row }) => <LastCommitCell branch={row.original} />,
  };

  const actionsCol = columnHelper.display({
    id: "actions",
    header: () => <span className="sr-only">Actions</span>,
    cell: ({ row }) =>
      onRequestDelete ? (
        <ActionsCell branch={row.original} onRequestDelete={onRequestDelete} />
      ) : null,
  });

  const cols: ColumnDef<typeof features, BranchInfo>[] = [
    selectCol,
    nameCol,
    statusCol,
    trackingCol,
  ];
  if (showPrBadges) {
    cols.push(prCol);
  }
  if (renderSessions) {
    cols.push(sessionsCol);
  }
  cols.push(lastCommitCol);

  return onRequestDelete ? [...cols, actionsCol] : cols;
}

function matchesFilter(branch: BranchInfo, filter: BranchFilter): boolean {
  switch (filter) {
    case "all":
      return true;
    case "active":
      return branch.status === "active";
    case "merged":
      return branch.status === "merged";
    case "gone":
      return branch.status === "gone";
    case "stale":
      return branch.isStale;
    default:
      return false;
  }
}

function SelectHeader() {
  return <span className="sr-only">Select</span>;
}

export function BranchTable({
  branches,
  prStatuses,
  showPrBadges,
  selectedBranchName,
  onSelectBranch,
  onDeleteBranches,
  renderSessions,
}: BranchTableProps) {
  const [filter, setFilter] = useState<BranchFilter>("all");
  const [query, setQuery] = useState("");
  const [sorting, setSorting] = useState<SortingState>([{ id: "lastCommitTimestamp", desc: true }]);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [pendingDelete, setPendingDelete] = useState<BranchInfo[]>([]);
  const [deleting, setDeleting] = useState(false);

  const prByBranch = useMemo(() => {
    const map = new Map<string, PrStatus>();
    for (const pr of prStatuses) {
      map.set(pr.branchName, pr);
    }
    return map;
  }, [prStatuses]);

  const counts = useMemo(
    () => ({
      all: branches.length,
      active: branches.filter((b) => b.status === "active").length,
      merged: branches.filter((b) => b.status === "merged").length,
      gone: branches.filter((b) => b.status === "gone").length,
      stale: branches.filter((b) => b.isStale).length,
    }),
    [branches],
  );

  const filteredData = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return branches.filter((branch) => {
      if (!matchesFilter(branch, filter)) {
        return false;
      }
      if (!normalized) {
        return true;
      }
      return (
        branch.name.toLowerCase().includes(normalized) ||
        branch.lastCommitSubject.toLowerCase().includes(normalized) ||
        (branch.upstream?.toLowerCase().includes(normalized) ?? false)
      );
    });
  }, [branches, filter, query]);

  const hasDeleteHandler = Boolean(onDeleteBranches);
  const requestDeleteSingle = useCallback((branch: BranchInfo) => {
    setPendingDelete([branch]);
  }, []);

  const columns = useMemo(
    () =>
      buildColumns(
        prByBranch,
        showPrBadges,
        hasDeleteHandler ? requestDeleteSingle : undefined,
        renderSessions,
      ),
    [prByBranch, showPrBadges, hasDeleteHandler, requestDeleteSingle, renderSessions],
  );

  const table = useTable({
    features,
    data: filteredData,
    columns,
    getRowId: (branch) => branch.name,
    enableRowSelection: (row) => getBranchDeletionBlockReason(row.original) === null,
    state: {
      sorting,
      rowSelection,
    },
    onSortingChange: setSorting,
    onRowSelectionChange: setRowSelection,
  });

  const filterButtons: { id: BranchFilter; label: string; count: number }[] = [
    { id: "all", label: "All", count: counts.all },
    { id: "active", label: "Active", count: counts.active },
    { id: "merged", label: "Merged", count: counts.merged },
    { id: "gone", label: "Gone", count: counts.gone },
    { id: "stale", label: "Stale", count: counts.stale },
  ];

  const handleSelectCleanable = () => {
    const next: RowSelectionState = {};
    for (const branch of branches) {
      if (
        getBranchDeletionBlockReason(branch) === null &&
        (branch.status === "merged" || branch.status === "gone")
      ) {
        next[branch.name] = true;
      }
    }
    setRowSelection(next);
  };

  const selectedBranches = branches.filter((branch) => Boolean(rowSelection[branch.name]));
  const selectedCount = selectedBranches.length;

  const handleConfirmDelete = async (requests: DeleteBranchRequest[]) => {
    if (!onDeleteBranches) {
      return;
    }
    setDeleting(true);
    try {
      await onDeleteBranches(requests);
      setRowSelection({});
      setPendingDelete([]);
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex h-full flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="tablist"
          aria-label="Branch filters"
          className="flex flex-wrap items-center gap-1"
        >
          {filterButtons.map((item) => (
            <Button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={filter === item.id}
              variant={filter === item.id ? "default" : "secondary"}
              size="sm"
              className="h-7 gap-1.5 px-2.5 text-xs"
              onClick={() => {
                setFilter(item.id);
              }}
            >
              <span>{item.label}</span>
              <span className="font-mono text-[10px] opacity-80">{item.count}</span>
            </Button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <div className="relative w-52">
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              aria-label="Filter branches"
              placeholder="Filter branches..."
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
              }}
              className="pl-8"
            />
          </div>
          <Button
            variant="outline"
            size="sm"
            className="h-8 text-xs"
            onClick={handleSelectCleanable}
          >
            Select Cleanable
          </Button>
          {selectedCount > 0 && (
            <div className="flex items-center gap-1.5">
              <Badge variant="secondary" className="font-mono text-[11px]">
                {selectedCount} selected
              </Badge>
              {onDeleteBranches && (
                <Button
                  variant="destructive"
                  size="sm"
                  className="h-8 text-xs"
                  onClick={() => {
                    setPendingDelete(selectedBranches);
                  }}
                >
                  <Trash2 className="size-3.5" aria-hidden="true" />
                  Delete Selected ({selectedCount})
                </Button>
              )}
            </div>
          )}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-border bg-card/40">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="sticky top-0 z-10 border-b border-border bg-card text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id}>
                {headerGroup.headers.map((header) => {
                  const canSort = header.column.getCanSort();
                  return (
                    <th key={header.id} className="px-3 py-2 whitespace-nowrap">
                      {header.isPlaceholder ? null : canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className="inline-flex items-center gap-1 uppercase hover:text-foreground"
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          <ArrowUpDown className="size-3 opacity-60" aria-hidden="true" />
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-border/60">
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-4 py-8 text-center text-xs text-muted-foreground"
                >
                  No branches match the current filter.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => {
                const isSelected = row.original.name === selectedBranchName;
                return (
                  <tr
                    key={row.id}
                    onClick={() => {
                      onSelectBranch(row.original.name);
                    }}
                    className={cn(
                      "cursor-pointer transition-colors hover:bg-accent/40",
                      isSelected && "bg-primary/10 hover:bg-primary/15",
                    )}
                  >
                    {row.getVisibleCells().map((cell) => (
                      <td key={cell.id} className="px-2.5 py-1.5 align-middle">
                        {flexRender(cell.column.columnDef.cell, cell.getContext())}
                      </td>
                    ))}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {onDeleteBranches && (
        <DeleteBranchesDialog
          open={pendingDelete.length > 0}
          branches={pendingDelete}
          submitting={deleting}
          onOpenChange={(open) => {
            if (!open) {
              setPendingDelete([]);
            }
          }}
          onConfirm={handleConfirmDelete}
        />
      )}
    </div>
  );
}
