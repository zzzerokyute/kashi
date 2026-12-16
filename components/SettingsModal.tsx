"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  CheckCircle2,
  Download,
  FolderOpen,
  HardDrive,
  Loader2,
  RefreshCw,
  RotateCcw,
  X,
  XCircle,
} from "lucide-react";
import { usePlayer } from "@/lib/player-store";
import { useUpdater } from "@/lib/updater";
import type { StorageInfo } from "@/lib/types";
import { getStorageInfo, isTauriEnvironment, openSongsFolder } from "@/lib/utakit-client";

const TRANSLATE_OPTIONS = [
  { code: "", label: "None" },
  { code: "en", label: "English (en)" },
  { code: "id", label: "Indonesian (id)" },
  { code: "ja", label: "Japanese (ja)" },
  { code: "ko", label: "Korean (ko)" },
  { code: "zh", label: "Chinese (zh)" },
  { code: "es", label: "Spanish (es)" },
  { code: "fr", label: "French (fr)" },
];

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let idx = 0;
  let val = bytes;
  while (val >= 1024 && idx < units.length - 1) {
    val /= 1024;
    idx += 1;
  }
  return `${val.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function SettingsModal() {
  const {
    settingsOpen,
    setSettingsOpen,
    backend,
    health,
    restartBackend,
    defaultTranslateLang,
    setDefaultTranslateLang,
  } = usePlayer();

  const {
    status: updateStatus,
    currentVersion,
    availableVersion,
    releaseNotes,
    downloadProgress,
    error: updateError,
    checkForUpdates,
    downloadAndInstall,
    restartToUpdate,
  } = useUpdater();

  const [storage, setStorage] = useState<StorageInfo | null>(null);

  useEffect(() => {
    if (!settingsOpen) return;
    let active = true;
    void getStorageInfo().then((info) => {
      if (active) setStorage(info);
    });
    return () => {
      active = false;
    };
  }, [settingsOpen]);

  return (
    <AnimatePresence>
      {settingsOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setSettingsOpen(false);
          }}
        >
          <motion.div
            initial={{ opacity: 0, scale: 0.94, y: 12 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 10 }}
            transition={{ type: "spring", stiffness: 380, damping: 28 }}
            className="glass-panel w-full max-w-md rounded-3xl p-6 text-white"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-[17px] font-semibold tracking-tight">Settings</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                className="glass-button flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/75 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-5 space-y-5 text-xs">
              {/* Default Translation */}
              <div className="flex items-center justify-between gap-4">
                <div>
                  <div className="font-medium text-white/90">Default Translation</div>
                  <div className="text-[11px] text-white/45">
                    Applied when adding new songs
                  </div>
                </div>
                <select
                  value={defaultTranslateLang}
                  onChange={(e) => setDefaultTranslateLang(e.target.value)}
                  className="h-8 rounded-xl border border-white/15 bg-white/[0.09] px-3 text-xs text-white focus:border-white/35 focus:outline-none"
                >
                  {TRANSLATE_OPTIONS.map((opt) => (
                    <option key={opt.code} value={opt.code} className="bg-[#1e1c1c] text-white">
                      {opt.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="h-px bg-white/10" />

              {/* Local Utakit Engine & Diagnostics */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
                    Local utakit Engine
                  </span>
                  <button
                    type="button"
                    onClick={() => void restartBackend()}
                    className="flex items-center gap-1 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/80 transition-colors hover:bg-white/18 hover:text-white"
                  >
                    <RotateCcw className="h-3 w-3" />
                    <span>Restart</span>
                  </button>
                </div>

                <div className="space-y-1.5 rounded-2xl bg-white/[0.05] p-3">
                  <div className="flex items-center justify-between">
                    <span className="text-white/60">Status</span>
                    <span className="font-medium capitalize text-white">
                      {backend.status}
                      {backend.launchMode ? ` (${backend.launchMode})` : ""}
                    </span>
                  </div>

                  {health && (
                    <>
                      <div className="flex items-center justify-between">
                        <span className="text-white/60">ffmpeg</span>
                        <StatusPill ok={health.environment.ffmpeg_available} />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-white/60">crispasr</span>
                        <StatusPill ok={health.environment.crispasr_available} />
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-white/60">Accelerator</span>
                        <span className="font-mono text-[11px] uppercase text-white/85">
                          {health.environment.torch_device} / {health.environment.ct2_device}
                        </span>
                      </div>
                    </>
                  )}

                  {backend.error && (
                    <pre className="mt-2 max-h-28 overflow-auto whitespace-pre-wrap break-words rounded-xl bg-red-500/15 p-2.5 font-mono text-[10.5px] leading-relaxed text-red-200">
                      {backend.error}
                    </pre>
                  )}
                </div>
              </div>

              {/* Local Storage */}
              {isTauriEnvironment() && (
                <>
                  <div className="h-px bg-white/10" />
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
                        Local Storage
                      </span>
                      <button
                        type="button"
                        onClick={() => void openSongsFolder()}
                        className="flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/80 transition-colors hover:bg-white/18 hover:text-white"
                      >
                        <FolderOpen className="h-3 w-3" />
                        <span>Open Songs Folder</span>
                      </button>
                    </div>

                    <div className="space-y-1.5 rounded-2xl bg-white/[0.05] p-3">
                      <div className="flex items-center justify-between">
                        <span className="flex items-center gap-1.5 text-white/60">
                          <HardDrive className="h-3.5 w-3.5" />
                          Songs ({storage ? storage.songCount : "—"})
                        </span>
                        <span className="font-medium tabular-nums text-white/90">
                          {storage ? formatBytes(storage.songsBytes) : "…"}
                        </span>
                      </div>
                      <div className="flex items-center justify-between">
                        <span className="text-white/60">Lazy ML Models Cache</span>
                        <span className="font-medium tabular-nums text-white/90">
                          {storage ? formatBytes(storage.modelsBytes) : "…"}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="h-px bg-white/10" />

                  {/* App Updates */}
                  <div className="space-y-2.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
                        Updates
                      </span>

                      {updateStatus === "available" ? (
                        <button
                          type="button"
                          onClick={() => void downloadAndInstall()}
                          className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1 text-[11px] font-semibold text-black transition-opacity hover:opacity-90"
                        >
                          <Download className="h-3 w-3" />
                          <span>Download &amp; Install</span>
                        </button>
                      ) : updateStatus === "ready-to-restart" ? (
                        <button
                          type="button"
                          onClick={() => void restartToUpdate()}
                          className="flex items-center gap-1.5 rounded-full bg-emerald-400 px-3 py-1 text-[11px] font-semibold text-black transition-opacity hover:opacity-90"
                        >
                          <RotateCcw className="h-3 w-3" />
                          <span>Restart &amp; Update</span>
                        </button>
                      ) : updateStatus === "checking" || updateStatus === "downloading" ? (
                        <button
                          type="button"
                          disabled
                          className="flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/60"
                        >
                          <Loader2 className="h-3 w-3 animate-spin" />
                          <span>
                            {updateStatus === "checking" ? "Checking…" : "Downloading…"}
                          </span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void checkForUpdates({ silent: false })}
                          className="flex items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-[11px] font-medium text-white/80 transition-colors hover:bg-white/18 hover:text-white"
                        >
                          <RefreshCw className="h-3 w-3" />
                          <span>Check for Updates</span>
                        </button>
                      )}
                    </div>

                    <div className="space-y-2 rounded-2xl bg-white/[0.05] p-3">
                      <div className="flex items-center justify-between gap-3">
                        <span className="font-medium text-white/90">
                          Kashi {currentVersion ? `v${currentVersion}` : "…"}
                        </span>
                        <span
                          className={`truncate text-[11px] font-medium ${
                            updateStatus === "error"
                              ? "text-red-300"
                              : updateStatus === "available"
                                ? "text-sky-300"
                                : updateStatus === "up-to-date" ||
                                    updateStatus === "ready-to-restart"
                                  ? "text-emerald-300"
                                  : "text-white/60"
                          }`}
                          title={updateError ?? undefined}
                        >
                          {updateStatus === "checking"
                            ? "Checking for updates…"
                            : updateStatus === "available" && availableVersion
                              ? `v${availableVersion} available`
                              : updateStatus === "up-to-date"
                                ? "Up to date"
                                : updateStatus === "downloading"
                                  ? downloadProgress != null
                                    ? `Downloading ${downloadProgress}%`
                                    : "Downloading…"
                                  : updateStatus === "ready-to-restart"
                                    ? "Ready to restart"
                                    : updateStatus === "error"
                                      ? updateError || "Update failed"
                                      : "Automatic checks enabled"}
                        </span>
                      </div>

                      {updateStatus === "downloading" && (
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/15">
                          <div
                            className="h-full rounded-full bg-white transition-[width] duration-150"
                            style={{ width: `${downloadProgress ?? 15}%` }}
                          />
                        </div>
                      )}

                      {updateStatus === "available" && releaseNotes && (
                        <div className="max-h-24 overflow-y-auto whitespace-pre-wrap rounded-xl bg-black/25 p-2.5 text-[11px] leading-relaxed text-white/70">
                          {releaseNotes}
                        </div>
                      )}
                    </div>
                  </div>
                </>
              )}
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function StatusPill({ ok }: { ok: boolean }) {
  return (
    <span
      className={`inline-flex items-center gap-1 text-[11px] font-medium ${
        ok ? "text-emerald-300" : "text-amber-300"
      }`}
    >
      {ok ? <CheckCircle2 className="h-3 w-3" /> : <XCircle className="h-3 w-3" />}
      <span>{ok ? "Ready" : "Missing"}</span>
    </span>
  );
}
