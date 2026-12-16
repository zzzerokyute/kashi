"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  Check,
  Copy,
  Download,
  Loader2,
  MoreHorizontal,
  Music,
  Pause,
  Play,
  RefreshCw,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Star,
  Trash2,
} from "lucide-react";
import { formatRemainingTime, formatTime } from "@/lib/format";
import { usePlayer } from "@/lib/player-store";
import { isTauriEnvironment, songFileUrl } from "@/lib/utakit-client";

export function NowPlayingPanel() {
  const {
    backend,
    activeSong,
    activeSongId,
    isPlaying,
    isLoadingAudio,
    hasStems,
    audioError,
    shuffle,
    repeat,
    favorites,
    lyricsPrefs,
    togglePlay,
    seek,
    nextTrack,
    prevTrack,
    toggleShuffle,
    cycleRepeat,
    toggleFavorite,
    triggerExport,
    deleteSong,
    submitUrls,
    subscribeTime,
    getTimeSnapshot,
  } = usePlayer();

  const [menuOpen, setMenuOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [exportFeedback, setExportFeedback] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [scrubHovered, setScrubHovered] = useState(false);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const scrubTrackRef = useRef<HTMLDivElement>(null);
  const fillRef = useRef<HTMLDivElement>(null);
  const thumbRef = useRef<HTMLDivElement>(null);
  const elapsedRef = useRef<HTMLSpanElement>(null);
  const remainingRef = useRef<HTMLSpanElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const isScrubbingRef = useRef(false);

  // High-frequency 60fps DOM updates for timeline without React re-renders
  const paintTimeline = useCallback((current: number, duration: number) => {
    const pct = duration > 0 ? Math.max(0, Math.min(100, (current / duration) * 100)) : 0;
    if (fillRef.current) fillRef.current.style.width = `${pct}%`;
    if (thumbRef.current) thumbRef.current.style.left = `${pct}%`;
    if (elapsedRef.current) elapsedRef.current.textContent = formatTime(current);
    if (remainingRef.current) {
      remainingRef.current.textContent = formatRemainingTime(current, duration);
    }
  }, []);

  useEffect(() => {
    const snap = getTimeSnapshot();
    paintTimeline(snap.currentTime, snap.duration || activeSong?.duration || 0);
    return subscribeTime(({ currentTime, duration }) => {
      if (!isScrubbingRef.current) {
        paintTimeline(currentTime, duration || activeSong?.duration || 0);
      }
    });
  }, [subscribeTime, getTimeSnapshot, paintTimeline, activeSong?.duration, activeSongId]);

  useEffect(() => {
    if (!menuOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    window.addEventListener("mousedown", handleClickOutside);
    return () => window.removeEventListener("mousedown", handleClickOutside);
  }, [menuOpen]);

  const computeScrubTime = useCallback(
    (clientX: number) => {
      const rect = scrubTrackRef.current?.getBoundingClientRect();
      const duration = getTimeSnapshot().duration || activeSong?.duration || 0;
      if (!rect || rect.width <= 0 || duration <= 0) return 0;
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      return ratio * duration;
    },
    [getTimeSnapshot, activeSong?.duration],
  );

  const handleScrubDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!activeSong) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    isScrubbingRef.current = true;
    setIsScrubbing(true);
    const targetTime = computeScrubTime(e.clientX);
    const duration = getTimeSnapshot().duration || activeSong.duration || 0;
    paintTimeline(targetTime, duration);
  };

  const handleScrubMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing || !activeSong) return;
    const targetTime = computeScrubTime(e.clientX);
    const duration = getTimeSnapshot().duration || activeSong.duration || 0;
    paintTimeline(targetTime, duration);
  };

  const handleScrubUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isScrubbing || !activeSong) return;
    isScrubbingRef.current = false;
    setIsScrubbing(false);
    const targetTime = computeScrubTime(e.clientX);
    seek(targetTime);
  };

  const handleExport = async (fmt: "lrc" | "ass" | "vtt") => {
    if (!activeSong) return;
    try {
      const files = await triggerExport(activeSong.id, [fmt], lyricsPrefs.translationLang);
      setExportFeedback(`Saved ${files.join(", ")}`);
      setTimeout(() => setExportFeedback(null), 2600);
    } catch {
      setExportFeedback("Export failed");
      setTimeout(() => setExportFeedback(null), 2600);
    }
  };

  const handleCopyUrl = async () => {
    if (!activeSong) return;
    try {
      await navigator.clipboard.writeText(activeSong.source_url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleReprocess = async () => {
    if (!activeSong) return;
    setMenuOpen(false);
    await submitUrls([activeSong.source_url], {
      translateTo: lyricsPrefs.translationLang || null,
      force: true,
    });
  };

  const thumbUrl =
    activeSong?.files.thumbnail && backend.baseUrl
      ? songFileUrl(backend.baseUrl, activeSong.id, activeSong.files.thumbnail)
      : null;

  const isFav = activeSongId ? favorites.has(activeSongId) : false;

  const subtitleParts = [activeSong?.artist, activeSong?.album].filter(Boolean);
  const subtitle =
    subtitleParts.join(" — ") || (activeSong ? "Unknown Artist" : "Paste a link to start");

  return (
    <section className="flex h-full w-full flex-col items-center justify-center pb-10">
      <div className="w-full max-w-[340px]">
        {/* Viewport-aware square artwork so controls keep generous bottom breathing room */}
        <div className="mx-auto flex aspect-square w-[min(100%,44vh)] max-w-[320px] items-center justify-center">
          <motion.div
            animate={{
              scale: isPlaying ? 1 : 0.78,
              boxShadow: isPlaying
                ? "0 30px 64px rgba(0, 0, 0, 0.5)"
                : "0 18px 40px rgba(0, 0, 0, 0.36)",
            }}
            transition={{ type: "spring", stiffness: 260, damping: 25, mass: 0.9 }}
            className="relative h-full w-full overflow-hidden rounded-[18px] bg-white/[0.06] ring-1 ring-white/15"
          >
            {thumbUrl ? (
              <img
                key={activeSong?.id}
                src={thumbUrl}
                alt={activeSong?.title || "Album cover"}
                crossOrigin="anonymous"
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-white/[0.09] to-white/[0.02] text-white/30">
                <Music className="h-16 w-16 stroke-[1.3]" />
              </div>
            )}

            {isLoadingAudio && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/30 backdrop-blur-[2px]">
                <Loader2 className="h-7 w-7 animate-spin text-white/90" />
              </div>
            )}
          </motion.div>
        </div>

        {/* Track Title, Artist & Action Icons */}
        <div className="mt-5 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <h1 className="truncate text-[18px] font-semibold leading-tight tracking-[-0.015em] text-white">
              {activeSong?.title || "No Track Selected"}
            </h1>
            <p className="mt-0.5 truncate text-[15px] font-normal text-white/60">
              {subtitle}
            </p>
          </div>

          <div className="relative flex shrink-0 items-center gap-2" ref={menuRef}>
            <motion.button
              type="button"
              whileTap={{ scale: 0.82 }}
              disabled={!activeSongId}
              onClick={() => activeSongId && toggleFavorite(activeSongId)}
              title={isFav ? "Remove from Favorites" : "Favorite"}
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.14] text-white/85 transition-colors hover:bg-white/[0.22] disabled:opacity-35"
            >
              <Star
                className={`h-4 w-4 transition-colors ${
                  isFav ? "fill-white text-white" : "text-white/85"
                }`}
              />
            </motion.button>

            <motion.button
              type="button"
              whileTap={{ scale: 0.85 }}
              disabled={!activeSong}
              onClick={() => setMenuOpen((o) => !o)}
              title="Song actions"
              className="flex h-8 w-8 items-center justify-center rounded-full bg-white/[0.14] text-white/85 transition-colors hover:bg-white/[0.22] disabled:opacity-35"
            >
              <MoreHorizontal className="h-4 w-4" />
            </motion.button>

            <AnimatePresence>
              {menuOpen && activeSong && (
                <motion.div
                  initial={{ opacity: 0, scale: 0.92, y: 6 }}
                  animate={{ opacity: 1, scale: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.94, y: 4 }}
                  transition={{ type: "spring", stiffness: 420, damping: 30 }}
                  className="glass-panel absolute right-0 top-10 z-40 w-52 origin-top-right rounded-2xl p-1.5 text-xs text-white/90"
                >
                  <div className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-white/45">
                    Export Subtitles
                  </div>
                  {(["lrc", "ass", "vtt"] as const).map((fmt) => (
                    <button
                      key={fmt}
                      type="button"
                      onClick={() => void handleExport(fmt)}
                      className="flex w-full items-center justify-between rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-white/12"
                    >
                      <span className="flex items-center gap-2">
                        <Download className="h-3.5 w-3.5 text-white/65" />
                        Export .{fmt.toUpperCase()}
                      </span>
                      <span className="text-[10px] text-white/40">{fmt}</span>
                    </button>
                  ))}

                  <div className="my-1 h-px bg-white/10" />

                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-white/12"
                  >
                    {copiedUrl ? (
                      <Check className="h-3.5 w-3.5 text-emerald-300" />
                    ) : (
                      <Copy className="h-3.5 w-3.5 text-white/65" />
                    )}
                    <span>{copiedUrl ? "Copied URL" : "Copy Source URL"}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleReprocess()}
                    className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left transition-colors hover:bg-white/12"
                  >
                    <RefreshCw className="h-3.5 w-3.5 text-white/65" />
                    <span>Re-process Song</span>
                  </button>

                  {isTauriEnvironment() && (
                    <>
                      <div className="my-1 h-px bg-white/10" />
                      {confirmDelete ? (
                        <button
                          type="button"
                          onClick={() => {
                            setConfirmDelete(false);
                            setMenuOpen(false);
                            void deleteSong(activeSong.id);
                          }}
                          className="flex w-full items-center gap-2 rounded-xl bg-red-500/25 px-2.5 py-1.5 text-left text-red-100 transition-colors hover:bg-red-500/35"
                        >
                          <Trash2 className="h-3.5 w-3.5 text-red-200" />
                          <span>Confirm Delete</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(true)}
                          className="flex w-full items-center gap-2 rounded-xl px-2.5 py-1.5 text-left text-red-200/85 transition-colors hover:bg-red-500/15 hover:text-red-100"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          <span>Delete Song</span>
                        </button>
                      )}
                    </>
                  )}

                  {exportFeedback && (
                    <div className="mt-1 rounded-xl bg-emerald-500/20 px-2.5 py-1.5 text-[11px] text-emerald-200">
                      {exportFeedback}
                    </div>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Scrubbable Progress Bar */}
        <div className="mt-4">
          <div
            ref={scrubTrackRef}
            onPointerDown={handleScrubDown}
            onPointerMove={handleScrubMove}
            onPointerUp={handleScrubUp}
            onPointerCancel={handleScrubUp}
            onMouseEnter={() => setScrubHovered(true)}
            onMouseLeave={() => setScrubHovered(false)}
            className="relative flex h-5 cursor-pointer items-center"
          >
            <div
              className={`w-full overflow-hidden rounded-full bg-white/22 transition-all duration-150 ${
                scrubHovered || isScrubbing ? "h-[8px]" : "h-[6px]"
              }`}
            >
              <div ref={fillRef} className="h-full rounded-full bg-white/85" style={{ width: "0%" }} />
            </div>
            <div
              ref={thumbRef}
              className={`pointer-events-none absolute top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_1px_6px_rgba(0,0,0,0.45)] transition-transform duration-150 ${
                scrubHovered || isScrubbing ? "h-3.5 w-3.5 scale-100" : "h-3 w-3 scale-0"
              }`}
              style={{ left: "0%" }}
            />
          </div>

          <div className="mt-1.5 flex items-center justify-between text-[11.5px] font-medium text-white/50 tabular-nums">
            <span ref={elapsedRef}>0:00</span>
            <span className="text-[11px] tracking-wide text-white/45">
              {audioError ? (
                <span className="text-red-300">{audioError}</span>
              ) : activeSong ? (
                <>
                  {hasStems ? "Stems" : "Audio"}
                  {activeSong.language ? ` · ${activeSong.language.toUpperCase()}` : ""}
                </>
              ) : (
                "Kashi"
              )}
            </span>
            <span ref={remainingRef}>-0:00</span>
          </div>
        </div>

        {/* Transport Controls */}
        <div className="mt-4 flex items-center justify-between px-2">
          <motion.button
            type="button"
            whileTap={{ scale: 0.85 }}
            onClick={toggleShuffle}
            title="Shuffle"
            className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
              shuffle ? "text-white" : "text-white/55 hover:text-white/85"
            }`}
          >
            <Shuffle className="h-[18px] w-[18px]" />
            {shuffle && (
              <span className="absolute bottom-1 h-1 w-1 rounded-full bg-white" />
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.84 }}
            disabled={!activeSong}
            onClick={prevTrack}
            title="Previous"
            className="flex h-12 w-12 items-center justify-center rounded-full text-white/95 transition-colors hover:bg-white/10 disabled:opacity-35"
          >
            <SkipBack className="h-7 w-7 fill-current" />
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.86 }}
            disabled={!activeSong}
            onClick={() => void togglePlay()}
            title={isPlaying ? "Pause (Space)" : "Play (Space)"}
            className="flex h-14 w-14 items-center justify-center rounded-full text-white transition-colors hover:bg-white/10 disabled:opacity-35"
          >
            {isPlaying ? (
              <Pause className="h-9 w-9 fill-current" />
            ) : (
              <Play className="ml-0.5 h-9 w-9 fill-current" />
            )}
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.84 }}
            disabled={!activeSong}
            onClick={nextTrack}
            title="Next"
            className="flex h-12 w-12 items-center justify-center rounded-full text-white/95 transition-colors hover:bg-white/10 disabled:opacity-35"
          >
            <SkipForward className="h-7 w-7 fill-current" />
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.85 }}
            onClick={cycleRepeat}
            title={`Repeat: ${repeat}`}
            className={`relative flex h-9 w-9 items-center justify-center rounded-full transition-colors hover:bg-white/10 ${
              repeat !== "off" ? "text-white" : "text-white/55 hover:text-white/85"
            }`}
          >
            {repeat === "one" ? (
              <Repeat1 className="h-[18px] w-[18px]" />
            ) : (
              <Repeat className="h-[18px] w-[18px]" />
            )}
            {repeat !== "off" && (
              <span className="absolute bottom-1 h-1 w-1 rounded-full bg-white" />
            )}
          </motion.button>
        </div>
      </div>
    </section>
  );
}
