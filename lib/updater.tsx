"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { Update } from "@tauri-apps/plugin-updater";
import { isTauriEnvironment } from "@/lib/utakit-client";

export type UpdateStatus =
  | "idle"
  | "checking"
  | "available"
  | "up-to-date"
  | "downloading"
  | "ready-to-restart"
  | "error";

interface UpdaterContextValue {
  status: UpdateStatus;
  currentVersion: string | null;
  availableVersion: string | null;
  releaseNotes: string | null;
  downloadProgress: number | null;
  error: string | null;
  dismissed: boolean;
  checkForUpdates: (options?: { silent?: boolean }) => Promise<void>;
  downloadAndInstall: () => Promise<void>;
  restartToUpdate: () => Promise<void>;
  dismissBanner: () => void;
}

const UpdaterContext = createContext<UpdaterContextValue | null>(null);

function formatError(err: unknown): string {
  if (err instanceof Error) return err.message;
  if (typeof err === "string") return err;
  return "Failed to check for updates";
}

export function UpdaterProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<UpdateStatus>("idle");
  const [currentVersion, setCurrentVersion] = useState<string | null>(null);
  const [availableVersion, setAvailableVersion] = useState<string | null>(null);
  const [releaseNotes, setReleaseNotes] = useState<string | null>(null);
  const [downloadProgress, setDownloadProgress] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);

  const updateRef = useRef<Update | null>(null);
  const statusRef = useRef<UpdateStatus>("idle");
  const updateStatus = useCallback((next: UpdateStatus) => {
    statusRef.current = next;
    setStatus(next);
  }, []);

  const replaceUpdate = useCallback((next: Update | null) => {
    const prev = updateRef.current;
    if (prev && prev !== next) {
      void prev.close().catch(() => {});
    }
    updateRef.current = next;
  }, []);

  const checkForUpdates = useCallback(
    async (options?: { silent?: boolean }) => {
      if (!isTauriEnvironment()) return;
      if (statusRef.current === "checking" || statusRef.current === "downloading") return;

      const silent = options?.silent ?? false;
      if (!silent) {
        updateStatus("checking");
        setError(null);
      }

      try {
        const { check } = await import("@tauri-apps/plugin-updater");
        const update = await check();
        if (update) {
          replaceUpdate(update);
          setAvailableVersion(update.version);
          setReleaseNotes(update.body?.trim() || null);
          setDownloadProgress(null);
          setDismissed(false);
          setError(null);
          updateStatus("available");
        } else {
          replaceUpdate(null);
          setAvailableVersion(null);
          setReleaseNotes(null);
          setDownloadProgress(null);
          setError(null);
          updateStatus(silent ? "idle" : "up-to-date");
        }
      } catch (err) {
        if (silent) {
          return;
        }
        setError(formatError(err));
        updateStatus("error");
      }
    },
    [replaceUpdate, updateStatus],
  );

  const restartToUpdate = useCallback(async () => {
    if (!isTauriEnvironment()) return;
    try {
      const { relaunch } = await import("@tauri-apps/plugin-process");
      await relaunch();
    } catch (err) {
      setError(formatError(err));
      updateStatus("error");
    }
  }, [updateStatus]);

  const downloadAndInstall = useCallback(async () => {
    const update = updateRef.current;
    if (!isTauriEnvironment() || !update || statusRef.current === "downloading") return;

    updateStatus("downloading");
    setDownloadProgress(0);
    setError(null);

    let totalBytes: number | null = null;
    let downloadedBytes = 0;

    try {
      await update.downloadAndInstall((event) => {
        switch (event.event) {
          case "Started": {
            totalBytes = event.data.contentLength ?? null;
            downloadedBytes = 0;
            setDownloadProgress(totalBytes && totalBytes > 0 ? 0 : null);
            break;
          }
          case "Progress": {
            downloadedBytes += event.data.chunkLength;
            if (totalBytes && totalBytes > 0) {
              const pct = Math.min(100, Math.round((downloadedBytes / totalBytes) * 100));
              setDownloadProgress(pct);
            }
            break;
          }
          case "Finished": {
            setDownloadProgress(100);
            break;
          }
        }
      });

      setDownloadProgress(100);
      updateStatus("ready-to-restart");

      try {
        const { relaunch } = await import("@tauri-apps/plugin-process");
        await relaunch();
      } catch {
        // Leave status as ready-to-restart so the user can click Restart & Update.
      }
    } catch (err) {
      setError(formatError(err));
      setDownloadProgress(null);
      updateStatus("error");
    }
  }, [updateStatus]);

  const dismissBanner = useCallback(() => {
    setDismissed(true);
  }, []);

  useEffect(() => {
    if (!isTauriEnvironment()) return;
    let active = true;

    void import("@tauri-apps/api/app")
      .then((m) => m.getVersion())
      .then((ver) => {
        if (active) setCurrentVersion(ver);
      })
      .catch(() => {});

    const timer = window.setTimeout(() => {
      if (active) {
        void checkForUpdates({ silent: true });
      }
    }, 3500);

    return () => {
      active = false;
      window.clearTimeout(timer);
      const current = updateRef.current;
      if (current) {
        void current.close().catch(() => {});
        updateRef.current = null;
      }
    };
  }, [checkForUpdates]);

  const value = useMemo<UpdaterContextValue>(
    () => ({
      status,
      currentVersion,
      availableVersion,
      releaseNotes,
      downloadProgress,
      error,
      dismissed,
      checkForUpdates,
      downloadAndInstall,
      restartToUpdate,
      dismissBanner,
    }),
    [
      status,
      currentVersion,
      availableVersion,
      releaseNotes,
      downloadProgress,
      error,
      dismissed,
      checkForUpdates,
      downloadAndInstall,
      restartToUpdate,
      dismissBanner,
    ],
  );

  return <UpdaterContext.Provider value={value}>{children}</UpdaterContext.Provider>;
}

export function useUpdater(): UpdaterContextValue {
  const ctx = useContext(UpdaterContext);
  if (!ctx) {
    throw new Error("useUpdater must be used inside <UpdaterProvider>");
  }
  return ctx;
}
