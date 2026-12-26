export interface HealthStatus {
  status: string;
  version: string;
  platform: string;
}

export interface BonsaiMockIpc {
  healthCheck?: () => Promise<HealthStatus> | HealthStatus;
}

declare global {
  interface Window {
    __BONSAI_MOCK_IPC__?: BonsaiMockIpc;
    __TAURI_INTERNALS__?: unknown;
  }
}
