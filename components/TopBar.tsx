"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { motion } from "motion/react";
import {
  AlertCircle,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Settings,
  Volume1,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import { usePlayer } from "@/lib/player-store";
import { useUpdater } from "@/lib/updater";
import { isMacPlatform, isTauriEnvironment } from "@/lib/utakit-client";

const noopSubscribe = () => () => {};

export function TopBar() {
  const {
    backend,
    health,
    volume,
    muted,
    setVolume,
    toggleMute,
    compactMode,
    setCompactMode,
    openAddModal,
    setSettingsOpen,
    restartBackend,
  } = usePlayer();
  const {
    status: updateStatus,
    availableVersion,
    downloadProgress,
    dismissed: updateDismissed,
    dismissBanner,
    restartToUpdate,
  } = useUpdater();

  const isMac = useSyncExternalStore(noopSubscribe, isMacPlatform, () => true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [volHovered, setVolHovered] = useState(false);
  const [volDragging, setVolDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isTauriEnvironment()) return;
    let active = true;
    let unlisten: (() => void) | undefined;

    const syncFullscreen = async () => {
      try {
        const { getCurrentWindow } = await import("@tauri-apps/api/window");
        const win = getCurrentWindow();
        const fs = await win.isFullscreen();
        if (active) setIsFullscreen(fs);
        unlisten = await win.onResized(async () => {
          const nextFs = await win.isFullscreen();
          if (active) setIsFullscreen(nextFs);
        });
      } catch {
        // ignore if window API unavailable
      }
    };

    void syncFullscreen();
    return () => {
      active = false;
      unlisten?.();
    };
  }, []);

  const effectiveVolume = muted ? 0 : volume;

  const updateVolumeFromClientX = useCallback(
    (clientX: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const ratio = (clientX - rect.left) / rect.width;
      setVolume(Math.max(0, Math.min(1, ratio)));
    },
    [setVolume],
  );

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    setVolDragging(true);
    updateVolumeFromClientX(e.clientX);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!volDragging) return;
    updateVolumeFromClientX(e.clientX);
  };

  const handlePointerUp = () => {
    setVolDragging(false);
  };

  const VolumeIcon =
    muted || effectiveVolume === 0
      ? VolumeX
      : effectiveVolume < 0.5
        ? Volume1
        : Volume2;

  const missingDeps =
    health &&
    (!health.environment.ffmpeg_available || !health.environment.crispasr_available);

  return (
    <header
      className={`app-drag-region relative z-30 flex h-16 shrink-0 items-start justify-between px-5 pt-3 transition-[padding] duration-300 ${
        !isMac || isFullscreen ? "pl-5" : "pl-[92px]"
      }`}
    >
      {/* Left pure-icon Liquid Glass capsule */}
      <div className="app-no-drag flex items-center gap-2.5">
        <div className="glass-pill flex h-9 items-center gap-0.5 rounded-full p-0.5">
          <button
            type="button"
            onClick={() => openAddModal()}
            title={`Add YouTube or media link (${isMac ? "⌘V" : "Ctrl+V"})`}
            className="glass-button flex h-8 w-8 items-center justify-center rounded-full text-white/85 hover:text-white"
          >
            <Plus className="h-[16px] w-[16px] stroke-[2]" />
          </button>

          <button
            type="button"
            onClick={() => setCompactMode(!compactMode)}
            title={compactMode ? "Show player & lyrics" : "Focus lyrics"}
            className="glass-button flex h-8 w-8 items-center justify-center rounded-full text-white/85 hover:text-white"
          >
            {compactMode ? (
              <Maximize2 className="h-[15px] w-[15px]" />
            ) : (
              <Minimize2 className="h-[15px] w-[15px]" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            title="Settings & Diagnostics"
            className="glass-button flex h-8 w-8 items-center justify-center rounded-full text-white/85 hover:text-white"
          >
            <Settings className="h-[15px] w-[15px]" />
          </button>
        </div>

        {/* Subtle backend status pill only when starting, errored, or missing tools */}
        {backend.status === "starting" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            className="glass-pill flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[11px] font-medium text-white/80"
          >
            <Loader2 className="h-3 w-3 animate-spin text-white/75" />
            <span>Starting utakit…</span>
          </motion.div>
        )}

        {backend.status === "error" && (
          <div className="glass-pill flex h-8 items-center gap-1.5 rounded-full border-red-400/30 bg-red-500/15 px-3.5 text-[11px] font-medium text-red-100">
            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-300" />
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="max-w-[220px] truncate text-left transition-colors hover:text-white"
              title={backend.error ?? "Open Settings for backend details"}
            >
              {backend.error || "Backend offline"}
            </button>
            <button
              type="button"
              onClick={() => void restartBackend()}
              className="ml-1 rounded-full p-1 text-white/80 hover:bg-white/15 hover:text-white"
              title="Restart utakit server"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        )}

        {backend.status === "ready" && missingDeps && (
          <button
            type="button"
            onClick={() => setSettingsOpen(true)}
            className="glass-pill flex h-8 items-center gap-1.5 rounded-full border-amber-300/30 bg-amber-500/15 px-3.5 text-[11px] font-medium text-amber-100"
          >
            <AlertCircle className="h-3 w-3 text-amber-300" />
              <span>
                Missing{" "}
                {!health.environment.ffmpeg_available && !health.environment.crispasr_available
                  ? "ffmpeg & crispasr"
                  : !health.environment.ffmpeg_available
                    ? "ffmpeg"
                    : "crispasr"}
              </span>
            </button>
          )}

        {updateStatus === "available" && availableVersion && !updateDismissed && (
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            className="glass-pill flex h-8 items-center gap-1 rounded-full pl-3 pr-1.5 text-[11px] font-medium text-white/90"
          >
            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="flex items-center gap-1.5 text-white/85 transition-colors hover:text-white"
              title={`Update to Kashi v${availableVersion}`}
            >
              <Download className="h-3 w-3 text-sky-300" />
              <span>Update v{availableVersion}</span>
            </button>
            <button
              type="button"
              onClick={dismissBanner}
              aria-label="Dismiss update notification"
              className="flex h-5 w-5 items-center justify-center rounded-full text-white/55 transition-colors hover:bg-white/15 hover:text-white"
            >
              <X className="h-3 w-3" />
            </button>
          </motion.div>
        )}

        {updateStatus === "downloading" && (
          <div className="glass-pill flex h-8 items-center gap-1.5 rounded-full px-3.5 text-[11px] font-medium text-white/85">
            <Loader2 className="h-3 w-3 animate-spin text-sky-300" />
            <span className="tabular-nums">
              Updating{downloadProgress != null ? ` ${downloadProgress}%` : "…"}
            </span>
          </div>
        )}

        {updateStatus === "ready-to-restart" && (
          <button
            type="button"
            onClick={() => void restartToUpdate()}
            className="glass-pill flex h-8 items-center gap-1.5 rounded-full border-emerald-300/30 bg-emerald-500/15 px-3.5 text-[11px] font-medium text-emerald-100 transition-colors hover:bg-emerald-500/25"
          >
            <RotateCcw className="h-3 w-3 text-emerald-300" />
            <span>Restart to update</span>
          </button>
        )}
      </div>

      {/* Right pill: Apple Music Volume Slider with wide white capsule thumb */}
      <div
        className="app-no-drag glass-pill flex h-9 items-center gap-3 rounded-full px-3.5"
        onMouseEnter={() => setVolHovered(true)}
        onMouseLeave={() => setVolHovered(false)}
      >
        <div
          ref={trackRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          role="slider"
          aria-label="Volume"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(effectiveVolume * 100)}
          tabIndex={0}
          className="relative flex h-6 w-32 cursor-pointer items-center"
        >
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-white/75 transition-[width] duration-75"
              style={{ width: `${effectiveVolume * 100}%` }}
            />
          </div>
          <motion.div
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_8px_rgba(0,0,0,0.45)]"
            animate={{
              width: volHovered || volDragging ? 24 : 21,
              height: volHovered || volDragging ? 14 : 12,
            }}
            transition={{ type: "spring", stiffness: 500, damping: 32 }}
            style={{ left: `${effectiveVolume * 100}%` }}
          />
        </div>

        <button
          type="button"
          onClick={toggleMute}
          title={muted ? "Unmute (M)" : "Mute (M)"}
          className="flex h-6 w-6 items-center justify-center text-white/90 transition-colors hover:text-white"
        >
          <VolumeIcon className="h-4 w-4" />
        </button>
      </div>
    </header>
  );
}
