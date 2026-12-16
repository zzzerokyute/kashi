"use client";

import { useCallback, useRef, useState } from "react";
import { motion } from "motion/react";
import {
  AlertCircle,
  Loader2,
  Maximize2,
  Minimize2,
  Plus,
  RotateCcw,
  Volume1,
  Volume2,
  VolumeX,
} from "lucide-react";
import { usePlayer } from "@/lib/player-store";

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
    restartBackend,
  } = usePlayer();

  const [volHovered, setVolHovered] = useState(false);
  const [volDragging, setVolDragging] = useState(false);
  const trackRef = useRef<HTMLDivElement>(null);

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
    <header className="app-drag-region relative z-30 flex h-12 shrink-0 items-center justify-between px-4 pl-[84px]">
      {/* Left pill: Add URL & Focus/Compact toggle */}
      <div className="app-no-drag flex items-center gap-2">
        <div className="glass-pill flex h-8 items-center rounded-full p-0.5">
          <button
            type="button"
            onClick={() => openAddModal()}
            title="Add YouTube or media link (⌘V)"
            className="glass-button flex h-7 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-white/90 hover:text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add</span>
          </button>

          <div className="mx-0.5 h-3.5 w-px bg-white/15" />

          <button
            type="button"
            onClick={() => setCompactMode(!compactMode)}
            title={compactMode ? "Show player & lyrics" : "Focus lyrics"}
            className="glass-button flex h-7 w-7 items-center justify-center rounded-full text-white/80 hover:text-white"
          >
            {compactMode ? (
              <Maximize2 className="h-3.5 w-3.5" />
            ) : (
              <Minimize2 className="h-3.5 w-3.5" />
            )}
          </button>
        </div>

        {/* Backend status pill when starting, errored, or missing tools */}
        {backend.status === "starting" && (
          <motion.div
            initial={{ opacity: 0, scale: 0.94 }}
            animate={{ opacity: 1, scale: 1 }}
            className="glass-pill flex h-7 items-center gap-1.5 rounded-full px-3 text-[11px] font-medium text-white/80"
          >
            <Loader2 className="h-3 w-3 animate-spin text-white/75" />
            <span>Starting utakit…</span>
          </motion.div>
        )}

        {backend.status === "error" && (
          <div className="glass-pill flex h-7 items-center gap-1.5 rounded-full border-red-400/30 bg-red-500/15 px-3 text-[11px] font-medium text-red-100">
            <AlertCircle className="h-3.5 w-3.5 text-red-300" />
            <span className="max-w-[220px] truncate" title={backend.error ?? undefined}>
              {backend.error || "Backend offline"}
            </span>
            <button
              type="button"
              onClick={() => void restartBackend()}
              className="ml-1 rounded-full p-0.5 text-white/80 hover:bg-white/15 hover:text-white"
              title="Restart utakit server"
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          </div>
        )}

        {backend.status === "ready" && missingDeps && (
          <div
            className="glass-pill flex h-7 items-center gap-1.5 rounded-full border-amber-300/30 bg-amber-500/15 px-3 text-[11px] font-medium text-amber-100"
            title={`ffmpeg: ${health.environment.ffmpeg_available ? "ok" : "missing"}, crispasr: ${health.environment.crispasr_available ? "ok" : "missing"}`}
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
          </div>
        )}
      </div>

      {/* Right pill: Apple Music Volume Slider */}
      <div
        className="app-no-drag glass-pill flex h-8 items-center gap-2.5 rounded-full px-3"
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
          className="relative flex h-5 w-24 cursor-pointer items-center"
        >
          <div className="h-1 w-full overflow-hidden rounded-full bg-white/25">
            <div
              className="h-full rounded-full bg-white/90 transition-[width] duration-75"
              style={{ width: `${effectiveVolume * 100}%` }}
            />
          </div>
          <motion.div
            className="pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_6px_rgba(0,0,0,0.45)]"
            animate={{
              width: volHovered || volDragging ? 13 : 10,
              height: volHovered || volDragging ? 13 : 10,
            }}
            transition={{ type: "spring", stiffness: 500, damping: 32 }}
            style={{ left: `${effectiveVolume * 100}%` }}
          />
        </div>

        <button
          type="button"
          onClick={toggleMute}
          title={muted ? "Unmute (M)" : "Mute (M)"}
          className="flex h-5 w-5 items-center justify-center text-white/85 transition-colors hover:text-white"
        >
          <VolumeIcon className="h-3.5 w-3.5" />
        </button>
      </div>
    </header>
  );
}
