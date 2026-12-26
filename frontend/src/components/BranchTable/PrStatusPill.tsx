import { ExternalLink, GitMerge, GitPullRequest, GitPullRequestDraft } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type { PrStatus } from "@/types/ipc";

export interface PrStatusPillProps {
  pr: PrStatus;
  className?: string;
}

function formatPrLabel(pr: PrStatus): {
  label: string;
  tone: "merged" | "approved" | "draft" | "open" | "closed";
} {
  if (pr.state.toUpperCase() === "MERGED") {
    return { label: `#${pr.number} Merged`, tone: "merged" };
  }
  if (pr.isDraft) {
    return { label: `#${pr.number} Draft`, tone: "draft" };
  }
  if (pr.state.toUpperCase() === "CLOSED") {
    return { label: `#${pr.number} Closed`, tone: "closed" };
  }
  if (pr.reviewDecision?.toUpperCase() === "APPROVED") {
    return { label: `#${pr.number} Approved`, tone: "approved" };
  }
  if (pr.reviewDecision?.toUpperCase() === "CHANGES_REQUESTED") {
    return { label: `#${pr.number} Changes`, tone: "closed" };
  }
  return { label: `#${pr.number} Open`, tone: "open" };
}

export function PrStatusPill({ pr, className }: PrStatusPillProps) {
  const { label, tone } = formatPrLabel(pr);
  const toneClass =
    tone === "merged"
      ? "border-purple-500/40 bg-purple-500/15 text-purple-300 hover:bg-purple-500/25"
      : tone === "approved"
        ? "border-primary/40 bg-primary/15 text-primary hover:bg-primary/25"
        : tone === "draft"
          ? "border-border bg-secondary text-muted-foreground hover:text-foreground"
          : tone === "closed"
            ? "border-destructive/40 bg-destructive/15 text-destructive hover:bg-destructive/25"
            : "border-sky-500/40 bg-sky-500/15 text-sky-300 hover:bg-sky-500/25";

  return (
    <a
      href={pr.url}
      target="_blank"
      rel="noreferrer"
      onClick={(event) => {
        event.stopPropagation();
      }}
      className="inline-flex rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
    >
      <Badge
        variant="outline"
        className={cn("gap-1 px-2 py-0 text-[11px] leading-5", toneClass, className)}
      >
        {tone === "merged" ? (
          <GitMerge className="size-3" aria-hidden="true" />
        ) : tone === "draft" ? (
          <GitPullRequestDraft className="size-3" aria-hidden="true" />
        ) : (
          <GitPullRequest className="size-3" aria-hidden="true" />
        )}
        <span>{label}</span>
        <ExternalLink className="size-2.5 opacity-70" aria-hidden="true" />
      </Badge>
    </a>
  );
}
