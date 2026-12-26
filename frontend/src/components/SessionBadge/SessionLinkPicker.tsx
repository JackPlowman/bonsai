import { useState } from "react";

import { Link2, Sparkles } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import type { AiSession } from "@/types/ipc";

export interface SessionLinkPickerProps {
  branchName: string;
  sessions: AiSession[];
  onLink: (branchName: string, session: AiSession) => Promise<void>;
}

export function SessionLinkPicker({ branchName, sessions, onLink }: SessionLinkPickerProps) {
  const [open, setOpen] = useState(false);

  if (sessions.length === 0) {
    return null;
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="h-5 px-1.5 text-[10px] text-muted-foreground hover:text-foreground"
          aria-label={`Link AI session to ${branchName}`}
          onClick={(event) => {
            event.stopPropagation();
          }}
        >
          <Link2 className="size-2.5" aria-hidden="true" />
          Link
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-80 space-y-2"
        onClick={(event) => {
          event.stopPropagation();
        }}
      >
        <div className="text-xs font-semibold">Link session to {branchName}</div>
        <ul className="max-h-56 space-y-1 overflow-y-auto">
          {sessions.map((session) => (
            <li key={`${session.provider}:${session.sessionId}`}>
              <button
                type="button"
                onClick={() => {
                  void onLink(branchName, session).then(() => {
                    setOpen(false);
                  });
                }}
                className="flex w-full items-start gap-2 rounded-md border border-transparent px-2 py-1.5 text-left text-xs transition-colors hover:border-border hover:bg-accent/50"
              >
                <Sparkles className="mt-0.5 size-3 shrink-0 text-primary" aria-hidden="true" />
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium text-foreground">{session.title}</div>
                  <div className="truncate font-mono text-[10px] text-muted-foreground">
                    {session.provider} · {session.sessionId}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      </PopoverContent>
    </Popover>
  );
}
