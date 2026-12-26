import { useState } from "react";

import { Settings } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import type { RepoRecord, UserSettings } from "@/types/ipc";

const TERMINAL_OPTIONS = [
  { value: "wt.exe", label: "Windows Terminal (wt.exe)" },
  { value: "PowerShell", label: "PowerShell" },
  { value: "cmd", label: "Command Prompt (cmd)" },
  { value: "Terminal.app", label: "Terminal.app (macOS)" },
  { value: "iTerm2", label: "iTerm2 (macOS)" },
  { value: "Ghostty", label: "Ghostty (macOS)" },
  { value: "WezTerm", label: "WezTerm (macOS)" },
  { value: "Warp", label: "Warp (macOS)" },
];

export interface SettingsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: UserSettings;
  selectedRepo: RepoRecord | null;
  onSaveSettings: (next: UserSettings) => Promise<void>;
  onSaveBaseBranch: (repoId: string, baseBranch: string) => Promise<void>;
}

export function SettingsDialog({
  open,
  onOpenChange,
  settings,
  selectedRepo,
  onSaveSettings,
  onSaveBaseBranch,
}: SettingsDialogProps) {
  const [staleDays, setStaleDays] = useState(String(settings.staleThresholdDays));
  const [terminal, setTerminal] = useState(settings.preferredTerminal);
  const [showPrBadges, setShowPrBadges] = useState(settings.showPrBadges);
  const [baseBranch, setBaseBranch] = useState(selectedRepo?.baseBranch ?? "main");
  const [saving, setSaving] = useState(false);

  const handleOpenChange = (nextOpen: boolean) => {
    if (nextOpen) {
      setStaleDays(String(settings.staleThresholdDays));
      setTerminal(settings.preferredTerminal);
      setShowPrBadges(settings.showPrBadges);
      setBaseBranch(selectedRepo?.baseBranch ?? "main");
    }
    onOpenChange(nextOpen);
  };

  const handleSave = async () => {
    const parsedDays = Math.max(1, Number.parseInt(staleDays, 10) || 30);
    setSaving(true);
    try {
      await onSaveSettings({
        staleThresholdDays: parsedDays,
        preferredTerminal: terminal,
        showPrBadges,
      });
      if (selectedRepo && baseBranch.trim() && baseBranch.trim() !== selectedRepo.baseBranch) {
        await onSaveBaseBranch(selectedRepo.id, baseBranch.trim());
      }
      onOpenChange(false);
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Settings className="size-4 text-primary" aria-hidden="true" />
            Settings
          </DialogTitle>
          <DialogDescription>
            Configure stale-branch detection, optional GitHub PR badges, and terminal preferences.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-1 text-sm">
          <div className="space-y-1.5">
            <label htmlFor="bonsai-stale-days" className="text-xs font-medium text-foreground">
              Stale branch threshold (days)
            </label>
            <Input
              id="bonsai-stale-days"
              type="number"
              min={1}
              value={staleDays}
              onChange={(event) => {
                setStaleDays(event.target.value);
              }}
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="bonsai-terminal" className="text-xs font-medium text-foreground">
              Preferred terminal for session resume
            </label>
            <select
              id="bonsai-terminal"
              value={terminal}
              onChange={(event) => {
                setTerminal(event.target.value);
              }}
              className="flex h-8 w-full rounded-md border border-border bg-background px-2.5 py-1 text-xs text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            >
              {TERMINAL_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-lg border border-border bg-background/50 p-3">
            <div className="space-y-0.5">
              <label htmlFor="bonsai-pr-badges" className="text-xs font-medium text-foreground">
                Show GitHub PR status badges
              </label>
              <p className="text-[11px] text-muted-foreground">
                Uses local <code>gh</code> CLI (graceful no-op if unavailable).
              </p>
            </div>
            <Switch
              id="bonsai-pr-badges"
              checked={showPrBadges}
              onCheckedChange={setShowPrBadges}
            />
          </div>

          {selectedRepo && (
            <div className="space-y-1.5">
              <label htmlFor="bonsai-base-branch" className="text-xs font-medium text-foreground">
                Base branch for <span className="font-mono">{selectedRepo.name}</span>
              </label>
              <Input
                id="bonsai-base-branch"
                value={baseBranch}
                onChange={(event) => {
                  setBaseBranch(event.target.value);
                }}
              />
            </div>
          )}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            size="sm"
            disabled={saving}
            onClick={() => {
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button
            size="sm"
            disabled={saving}
            onClick={() => {
              void handleSave();
            }}
          >
            Save Settings
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
