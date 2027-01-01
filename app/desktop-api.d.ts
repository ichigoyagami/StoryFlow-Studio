export {};

declare global {
  interface Window {
    storyflowDesktop?: {
      isDesktop: true;
      getAppInfo(): Promise<{ name: string; version: string; author: string; dataFolder: string; installFolder: string; executable: string; isPackaged: boolean; rendererMode: string }>;
      logEvent(entry: { level?: string; source?: string; message: string; detail?: string }): Promise<boolean>;
      getDiagnostics(snapshot?: unknown): Promise<Record<string, unknown>>;
      saveDiagnostics(snapshot?: unknown): Promise<{ filePath: string } | null>;
      copyText(value: string): Promise<boolean>;
      openProject(): Promise<{ filePath: string; content: string } | null>;
      saveProject(content: string, suggestedName: string): Promise<{ filePath: string } | null>;
      showDataFolder(): Promise<boolean>;
      showInstallFolder(): Promise<boolean>;
      clearLocalDraft(): Promise<boolean>;
      onMenuAction(callback: (action: "new" | "open" | "save" | "diagnostics" | "theme-standard" | "theme-dark") => void): () => void;
      onClearConfirmed(callback: () => void): () => void;
    };
  }

  interface Window {
    __storyflowDiagnosticsSnapshot?: () => Record<string, unknown>;
  }
}
