import { useCallback, useEffect, useState } from "react";

import { AlertCircle, CheckCircle2, Loader2, RefreshCw, Sprout, Terminal } from "lucide-react";
import { Toaster } from "sonner";

import { healthCheck } from "@/api/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import type { HealthStatus } from "@/types/ipc";

type HealthState =
  | { kind: "loading" }
  | { kind: "connected"; data: HealthStatus }
  | { kind: "error"; message: string };

export function App() {
  const [health, setHealth] = useState<HealthState>({ kind: "loading" });

  const loadHealth = useCallback(async () => {
    setHealth({ kind: "loading" });
    try {
      const data = await healthCheck();
      setHealth({ kind: "connected", data });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "Failed to connect to the Bonsai backend.";
      setHealth({ kind: "error", message });
    }
  }, []);

  useEffect(() => {
    let cancelled = false;
    void healthCheck()
      .then((data) => {
        if (!cancelled) {
          setHealth({ kind: "connected", data });
        }
      })
      .catch((error: unknown) => {
        if (!cancelled) {
          const message =
            error instanceof Error ? error.message : "Failed to connect to the Bonsai backend.";
          setHealth({ kind: "error", message });
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-background p-6 text-foreground">
      <div className="w-full max-w-lg space-y-6">
        <header className="flex items-center gap-3.5">
          <div className="flex size-12 items-center justify-center rounded-xl border border-primary/30 bg-primary/15 text-primary shadow-sm">
            <Sprout className="size-6" aria-hidden="true" />
          </div>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Bonsai</h1>
            <p className="text-sm text-muted-foreground">
              Cross-platform Git worktree, branch cleanup &amp; AI session manager
            </p>
          </div>
        </header>

        <Card>
          <CardHeader>
            <div className="flex items-center justify-between gap-4">
              <CardTitle className="flex items-center gap-2">
                <Terminal className="size-4 text-muted-foreground" aria-hidden="true" />
                Backend Connection
              </CardTitle>
              {health.kind === "loading" && (
                <Badge variant="secondary">
                  <Loader2 className="size-3 animate-spin" aria-hidden="true" />
                  Checking...
                </Badge>
              )}
              {health.kind === "connected" && (
                <Badge variant="default">
                  <CheckCircle2 className="size-3" aria-hidden="true" />
                  Connected
                </Badge>
              )}
              {health.kind === "error" && (
                <Badge variant="destructive">
                  <AlertCircle className="size-3" aria-hidden="true" />
                  Disconnected
                </Badge>
              )}
            </div>
            <CardDescription>
              Verifies typed IPC communication with the Tauri v2 Rust backend.
            </CardDescription>
          </CardHeader>

          <CardContent>
            {health.kind === "loading" && (
              <p className="text-sm text-muted-foreground">
                Invoking <code className="font-mono text-xs text-foreground">health_check</code>...
              </p>
            )}

            {health.kind === "connected" && (
              <dl className="grid grid-cols-3 gap-3">
                <div className="rounded-lg border border-border bg-background/60 p-3">
                  <dt className="text-xs text-muted-foreground">Status</dt>
                  <dd className="mt-1 font-mono text-sm font-medium text-primary">
                    {health.data.status}
                  </dd>
                </div>
                <div className="rounded-lg border border-border bg-background/60 p-3">
                  <dt className="text-xs text-muted-foreground">Version</dt>
                  <dd className="mt-1 font-mono text-sm font-medium">v{health.data.version}</dd>
                </div>
                <div className="rounded-lg border border-border bg-background/60 p-3">
                  <dt className="text-xs text-muted-foreground">Platform</dt>
                  <dd className="mt-1 font-mono text-sm font-medium capitalize">
                    {health.data.platform}
                  </dd>
                </div>
              </dl>
            )}

            {health.kind === "error" && (
              <div
                role="alert"
                className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive"
              >
                {health.message}
              </div>
            )}
          </CardContent>

          <CardFooter className="justify-between border-t border-border/70 pt-4">
            <span className="text-xs text-muted-foreground">Phase 7.1 Frontend Scaffold</span>
            <Button
              variant="outline"
              size="sm"
              disabled={health.kind === "loading"}
              onClick={() => {
                void loadHealth();
              }}
            >
              <RefreshCw
                className={health.kind === "loading" ? "animate-spin" : undefined}
                aria-hidden="true"
              />
              Retry
            </Button>
          </CardFooter>
        </Card>
      </div>
      <Toaster theme="dark" position="bottom-right" />
    </div>
  );
}
