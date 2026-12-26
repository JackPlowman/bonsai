import { AlertTriangle, FolderGit2 } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";

export interface WorktreeBadgeProps {
  path: string;
  dirty: boolean;
  uncommittedCount: number;
  className?: string;
}

export function WorktreeBadge({ path, dirty, uncommittedCount, className }: WorktreeBadgeProps) {
  const fileLabel = uncommittedCount === 1 ? "file" : "files";

  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Badge
          variant={dirty ? "dirty" : "clean"}
          className={cn("cursor-default gap-1 px-1.5 py-0 text-[10px] leading-4", className)}
          data-worktree-state={dirty ? "dirty" : "clean"}
        >
          {dirty ? (
            <AlertTriangle className="size-2.5" aria-hidden="true" />
          ) : (
            <FolderGit2 className="size-2.5" aria-hidden="true" />
          )}
          Worktree
          {dirty && uncommittedCount > 0 ? ` (${uncommittedCount})` : ""}
        </Badge>
      </TooltipTrigger>
      <TooltipContent>
        <div className="space-y-1">
          <div className="font-medium">
            {dirty
              ? `Dirty worktree — ${uncommittedCount} uncommitted ${fileLabel}`
              : "Clean linked worktree"}
          </div>
          <div className="font-mono text-[11px] break-all text-muted-foreground">{path}</div>
        </div>
      </TooltipContent>
    </Tooltip>
  );
}
