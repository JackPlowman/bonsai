import { useMemo, type ReactNode } from "react";

import { GitBranch, Tag } from "lucide-react";

import { PrStatusPill } from "@/components/BranchTable/PrStatusPill";
import { WorktreeBadge } from "@/components/BranchTable/WorktreeBadge";
import { buildBezierPath, computeCommitGraphLayout } from "@/components/GitTree/laneLayout";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { BranchInfo, CommitNode, PrStatus } from "@/types/ipc";

const ROW_HEIGHT = 36;
const LANE_WIDTH = 16;
const PADDING_X = 12;

export interface GitTreeProps {
  commits: CommitNode[];
  branches: BranchInfo[];
  prStatuses: PrStatus[];
  showPrBadges: boolean;
  selectedBranchName: string | null;
  onSelectBranch: (branchName: string) => void;
  renderBranchAddon?: (branchName: string) => ReactNode;
}

export function GitTree({
  commits,
  branches,
  prStatuses,
  showPrBadges,
  selectedBranchName,
  onSelectBranch,
  renderBranchAddon,
}: GitTreeProps) {
  const layout = useMemo(() => computeCommitGraphLayout(commits), [commits]);

  const branchByName = useMemo(() => {
    const map = new Map<string, BranchInfo>();
    for (const branch of branches) {
      map.set(branch.name, branch);
    }
    return map;
  }, [branches]);

  const prByBranch = useMemo(() => {
    const map = new Map<string, PrStatus>();
    for (const pr of prStatuses) {
      map.set(pr.branchName, pr);
    }
    return map;
  }, [prStatuses]);

  if (commits.length === 0) {
    return (
      <div className="flex h-full items-center justify-center rounded-lg border border-dashed border-border p-6 text-xs text-muted-foreground">
        No commits available for this repository.
      </div>
    );
  }

  const graphWidth = PADDING_X * 2 + Math.max(layout.maxLanes - 1, 0) * LANE_WIDTH;
  const graphHeight = commits.length * ROW_HEIGHT;

  return (
    <div className="h-full overflow-auto rounded-lg border border-border bg-card/40">
      <div className="min-w-[780px]">
        <div className="sticky top-0 z-20 grid grid-cols-[340px_auto_1fr_120px_96px_68px] items-center gap-3 border-b border-border bg-card px-3 py-1.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
          <span>Refs / Badges</span>
          <span style={{ width: graphWidth }} className="text-center">
            Graph
          </span>
          <span>Commit</span>
          <span>Author</span>
          <span>Date</span>
          <span className="text-right">SHA</span>
        </div>

        <ul className="relative" style={{ height: graphHeight }}>
          {/* SVG Bezier commit rail layer */}
          <svg
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-[364px] z-10"
            width={graphWidth}
            height={graphHeight}
          >
            {layout.edges.map((edge, idx) => (
              <path
                key={`${edge.fromRow}-${edge.fromLane}-${edge.toRow}-${edge.toLane}-${idx}`}
                d={buildBezierPath(edge, ROW_HEIGHT, LANE_WIDTH, PADDING_X)}
                fill="none"
                stroke={edge.color}
                strokeWidth={2}
                strokeLinecap="round"
                opacity={0.9}
              />
            ))}
            {layout.nodes.map((node) => {
              const cx = PADDING_X + node.lane * LANE_WIDTH;
              const cy = node.row * ROW_HEIGHT + ROW_HEIGHT / 2;
              return (
                <g key={node.sha}>
                  {node.isHead && (
                    <circle
                      cx={cx}
                      cy={cy}
                      r={6.5}
                      fill="var(--card)"
                      stroke={node.color}
                      strokeWidth={2}
                    />
                  )}
                  <circle cx={cx} cy={cy} r={node.isHead ? 3.5 : 4} fill={node.color} />
                </g>
              );
            })}
          </svg>

          {layout.nodes.map((node) => {
            const localBranches = node.commit.refs.filter((r) => r.kind === "branch");
            const tags = node.commit.refs.filter((r) => r.kind === "tag");
            const remotes = node.commit.refs.filter((r) => r.kind === "remote");
            const primaryBranch = localBranches[0]?.name ?? null;
            const isHighlighted =
              selectedBranchName !== null &&
              localBranches.some((r) => r.name === selectedBranchName);

            return (
              <li
                key={node.sha}
                style={{ height: ROW_HEIGHT }}
                data-commit-sha={node.sha}
                data-selected={isHighlighted ? "true" : "false"}
                className={cn(
                  "grid grid-cols-[340px_auto_1fr_120px_96px_68px] items-center gap-3 border-b border-border/40 px-3 text-xs transition-colors hover:bg-accent/35",
                  isHighlighted && "bg-primary/10 hover:bg-primary/15",
                )}
              >
                {/* Pinned left gutter: ref pills, worktree badges, PR pills, and optional AI session chips */}
                <div className="flex min-w-0 items-center gap-1 overflow-x-auto">
                  {localBranches.map((ref) => {
                    const branchInfo = branchByName.get(ref.name);
                    const pr = showPrBadges ? prByBranch.get(ref.name) : undefined;
                    return (
                      <div key={`b-${ref.name}`} className="flex shrink-0 items-center gap-1">
                        <Badge
                          variant={ref.isHead ? "default" : "secondary"}
                          className="gap-1 px-1.5 py-0 font-mono text-[10px] leading-4"
                        >
                          <GitBranch className="size-2.5" aria-hidden="true" />
                          {ref.name}
                        </Badge>
                        {branchInfo?.worktreePath && (
                          <WorktreeBadge
                            path={branchInfo.worktreePath}
                            dirty={branchInfo.worktreeDirty}
                            uncommittedCount={branchInfo.uncommittedCount}
                          />
                        )}
                        {pr && (
                          <PrStatusPill pr={pr} className="px-1.5 py-0 text-[10px] leading-4" />
                        )}
                        {renderBranchAddon?.(ref.name)}
                      </div>
                    );
                  })}
                  {tags.map((ref) => (
                    <Badge
                      key={`t-${ref.name}`}
                      variant="outline"
                      className="shrink-0 gap-1 border-amber-500/40 bg-amber-500/10 px-1.5 py-0 font-mono text-[10px] leading-4 text-amber-300"
                    >
                      <Tag className="size-2.5" aria-hidden="true" />
                      {ref.name}
                    </Badge>
                  ))}
                  {localBranches.length === 0 &&
                    remotes.map((ref) => (
                      <Badge
                        key={`r-${ref.name}`}
                        variant="outline"
                        className="shrink-0 px-1.5 py-0 font-mono text-[10px] leading-4 text-muted-foreground"
                      >
                        {ref.name}
                      </Badge>
                    ))}
                </div>

                {/* Spacer aligned under the SVG rail */}
                <div style={{ width: graphWidth }} aria-hidden="true" />

                {primaryBranch ? (
                  <button
                    type="button"
                    onClick={() => {
                      onSelectBranch(primaryBranch);
                    }}
                    className="truncate text-left text-foreground hover:text-primary focus-visible:underline focus-visible:outline-none"
                  >
                    {node.commit.subject}
                  </button>
                ) : (
                  <span className="truncate text-foreground">{node.commit.subject}</span>
                )}
                <span className="truncate text-muted-foreground">{node.commit.author}</span>
                <span className="truncate text-muted-foreground">{node.commit.relativeDate}</span>
                <span className="text-right font-mono text-[11px] text-muted-foreground">
                  {node.commit.shortSha}
                </span>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
