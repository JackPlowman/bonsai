import { useState } from "react";

import { Clock, Link2Off, Loader2, Sparkles, Terminal } from "lucide-react";

import { getSessionPreview } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { AiSession, SessionPreview } from "@/types/ipc";

export interface SessionBadgeProps {
  session: AiSession;
  cwd: string;
  onResume: (session: AiSession, cwd: string) => Promise<void>;
  onUnlink?: (session: AiSession) => Promise<void>;
  compact?: boolean;
}

export function SessionBadge({
  session,
  cwd,
  onResume,
  onUnlink,
  compact = false,
}: SessionBadgeProps) {
  const [open, setOpen] = useState(false);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [preview, setPreview] = useState<SessionPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [resuming, setResuming] = useState(false);

  const isClaude = session.provider === "claude";
  const providerLabel = isClaude ? "Claude" : "Gemini";

  const handleOpenChange = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (nextOpen && !session.isExpired && session.transcriptPath && !preview) {
      const transcriptPath = session.transcriptPath;
      setLoadingPreview(true);
      setPreviewError(null);
      void getSessionPreview(session.provider, session.sessionId, transcriptPath)
        .then((loaded) => {
          setPreview(loaded);
        })
        .catch((err: unknown) => {
          setPreviewError(
            err instanceof Error ? err.message : "Unable to load transcript preview.",
          );
        })
        .finally(() => {
          setLoadingPreview(false);
        });
    }
  };

  const handleResume = async () => {
    if (session.isExpired || resuming) {
      return;
    }
    setResuming(true);
    try {
      await onResume(session, session.projectPath ?? cwd);
    } finally {
      setResuming(false);
    }
  };

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation();
          }}
          aria-label={`${providerLabel} session ${session.title}`}
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2 py-0 text-[10px] leading-4 font-medium whitespace-nowrap transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none",
            isClaude
              ? "border-amber-500/40 bg-amber-500/15 text-amber-200 hover:bg-amber-500/25"
              : "border-sky-500/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25",
            session.isExpired && "opacity-65",
          )}
        >
          {session.isLive && (
            <span
              className="size-1.5 animate-pulse rounded-full bg-emerald-400"
              aria-label="Live session"
            />
          )}
          <Sparkles className="size-2.5 shrink-0" aria-hidden="true" />
          <span>{providerLabel}</span>
          {session.isExpired && (
            <span className="inline-flex items-center gap-0.5 rounded bg-destructive/20 px-1 text-[9px] text-destructive">
              <Clock className="size-2" aria-hidden="true" />
              Expired
            </span>
          )}
          {!compact && session.isLive && <span className="text-emerald-300">Live</span>}
        </button>
      </PopoverTrigger>

      <PopoverContent
        className="w-96 space-y-3"
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <div className="space-y-1">
          <div className="flex items-start justify-between gap-2">
            <h3 className="text-sm leading-snug font-semibold text-foreground">{session.title}</h3>
            <div className="flex shrink-0 items-center gap-1">
              {session.isLive && (
                <Badge variant="default" className="gap-1 px-1.5 py-0 text-[10px] leading-4">
                  <span className="size-1.5 animate-pulse rounded-full bg-emerald-400" />
                  Live
                </Badge>
              )}
              {session.isExpired && (
                <Badge variant="destructive" className="px-1.5 py-0 text-[10px] leading-4">
                  Expired
                </Badge>
              )}
            </div>
          </div>
          <p className="font-mono text-[10px] text-muted-foreground">
            {providerLabel} · {session.sessionId} ·{" "}
            {session.linkedExplicitly ? "Explicit link" : "Auto-matched"}
          </p>
        </div>

        {session.isExpired ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
            Transcript file is missing or pruned by the default 30-day retention policy.
          </div>
        ) : loadingPreview ? (
          <div className="flex items-center gap-2 rounded-lg border border-border bg-background/60 p-3 text-xs text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            Loading transcript preview...
          </div>
        ) : previewError ? (
          <div className="rounded-lg border border-destructive/40 bg-destructive/10 p-2.5 text-xs text-destructive">
            {previewError}
          </div>
        ) : (
          <div className="space-y-2 rounded-lg border border-border bg-background/60 p-2.5 text-xs">
            {(preview?.firstPrompt ?? session.firstPrompt) && (
              <div>
                <div className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                  First Prompt
                </div>
                <p className="mt-0.5 line-clamp-3 text-foreground">
                  {preview?.firstPrompt ?? session.firstPrompt}
                </p>
              </div>
            )}
            {preview && preview.lastMessages.length > 0 && (
              <div className="space-y-1.5 border-t border-border/60 pt-2">
                <div className="text-[10px] font-medium tracking-wide text-muted-foreground uppercase">
                  Recent Messages
                </div>
                {preview.lastMessages.map((msg, idx) => (
                  <div key={`${msg.role}-${idx}`} className="space-y-0.5">
                    <span className="font-mono text-[10px] text-primary capitalize">
                      {msg.role}
                    </span>
                    <p className="line-clamp-2 text-[11px] text-muted-foreground">{msg.text}</p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-1">
          {session.linkedExplicitly && onUnlink ? (
            <Button
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
              onClick={() => {
                void onUnlink(session).then(() => {
                  setOpen(false);
                });
              }}
            >
              <Link2Off className="size-3" aria-hidden="true" />
              Unlink
            </Button>
          ) : (
            <span />
          )}

          <Button
            size="sm"
            className="h-7 text-xs"
            disabled={session.isExpired || resuming}
            onClick={() => {
              void handleResume();
            }}
          >
            <Terminal className="size-3" aria-hidden="true" />
            Resume in Terminal
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
