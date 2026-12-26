import { invoke } from "@tauri-apps/api/core";

import type { HealthStatus } from "@/types/ipc";

export function isTauriRuntime(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

export async function healthCheck(): Promise<HealthStatus> {
  if (typeof window !== "undefined" && window.__BONSAI_MOCK_IPC__?.healthCheck) {
    return await window.__BONSAI_MOCK_IPC__.healthCheck();
  }

  if (isTauriRuntime()) {
    return await invoke<HealthStatus>("health_check");
  }

  throw new Error("Tauri backend runtime is unavailable in standalone browser mode.");
}
