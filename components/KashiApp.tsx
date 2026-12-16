"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Link2, Music, Pause, Play, SkipForward } from "lucide-react";
import { extractUrlsFromText } from "@/lib/format";
import { PlayerProvider, usePlayer } from "@/lib/player-store";
import { UpdaterProvider } from "@/lib/updater";
import { songFileUrl } from "@/lib/utakit-client";
import { AddSongModal } from "./AddSongModal";
import { AmbientBackground } from "./AmbientBackground";
import { BottomControls } from "./BottomControls";
import { EmptyState } from "./EmptyState";
import { LibraryQueueView } from "./LibraryQueueView";
import { LyricsView } from "./LyricsView";
import { NowPlayingPanel } from "./NowPlayingPanel";
import { SettingsModal } from "./SettingsModal";
import { TopBar } from "./TopBar";

function KashiShell() {
  const {
    backend,
    libraryLoaded,
    songs,
    activeSong,
    isPlaying,
    rightView,
    compactMode,
    setCompactMode,
    addModalOpen,
    settingsOpen,
    setSettingsOpen,
    togglePlay,
    nextTrack,
    seek,
    getTimeSnapshot,
    volume,
    setVolume,
    toggleMute,
    openAddModal,
  } = usePlayer();

  const [dragOver, setDragOver] = useState(false);

  // Global keyboard shortcuts (Space, Arrows, Mute, Cmd/Ctrl+V, Escape)
  useEffect(() => {
    const isEditableTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;
      const tag = target.tagName.toLowerCase();
      return (
        tag === "input" ||
        tag === "textarea" ||
        tag === "select" ||
        target.isContentEditable
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && settingsOpen) {
        setSettingsOpen(false);
        return;
      }
      if (addModalOpen || settingsOpen || isEditableTarget(e.target)) return;

      if (e.code === "Space") {
        e.preventDefault();
        void togglePlay();
      } else if (e.code === "ArrowRight") {
        e.preventDefault();
        seek(getTimeSnapshot().currentTime + 5);
      } else if (e.code === "ArrowLeft") {
        e.preventDefault();
        seek(Math.max(0, getTimeSnapshot().currentTime - 5));
      } else if (e.code === "ArrowUp") {
        e.preventDefault();
        setVolume(Math.min(1, volume + 0.06));
      } else if (e.code === "ArrowDown") {
        e.preventDefault();
        setVolume(Math.max(0, volume - 0.06));
      } else if (e.key === "m" || e.key === "M") {
        e.preventDefault();
        toggleMute();
      } else if ((e.metaKey || e.ctrlKey) && (e.key === "v" || e.key === "V")) {
        e.preventDefault();
        void navigator.clipboard
          .readText()
          .then((text) => {
            const urls = extractUrlsFromText(text);
            openAddModal(urls.length > 0 ? urls.join("\n") : text.trim());
          })
          .catch(() => {
            openAddModal();
          });
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [
    addModalOpen,
    settingsOpen,
    setSettingsOpen,
    togglePlay,
    seek,
    getTimeSnapshot,
    volume,
    setVolume,
    toggleMute,
    openAddModal,
  ]);

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!dragOver) setDragOver(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target || !e.currentTarget.contains(e.relatedTarget as Node)) {
      setDragOver(false);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    const raw =
      e.dataTransfer.getData("text/uri-list") ||
      e.dataTransfer.getData("text/plain") ||
      "";
    const urls = extractUrlsFromText(raw);
    if (urls.length > 0) {
      openAddModal(urls.join("\n"));
    } else if (raw.trim()) {
      openAddModal(raw.trim());
    }
  };

  const showEmptyState =
    libraryLoaded && songs.length === 0 && !activeSong && rightView === "lyrics";
  const miniThumbUrl = activeSong?.files.thumbnail
    ? songFileUrl(backend.baseUrl, activeSong.id, activeSong.files.thumbnail) || null
    : null;

  return (
    <div
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      className="relative flex h-screen w-screen flex-col overflow-hidden"
    >
      <AmbientBackground />
      <TopBar />

      <main className="relative z-10 flex min-h-0 flex-1 overflow-hidden">
        {showEmptyState ? (
          <EmptyState />
        ) : (
          <div className="mx-auto flex h-full w-full max-w-[1440px] items-stretch">
            {/* Left Now Playing Column (46% proportion, collapses smoothly in focus mode) */}
            <AnimatePresence initial={false}>
              {!compactMode && (
                <motion.div
                  key="now-playing-col"
                  initial={{ opacity: 0, width: 0, x: -20 }}
                  animate={{ opacity: 1, width: "46%", x: 0 }}
                  exit={{ opacity: 0, width: 0, x: -20 }}
                  transition={{ type: "spring", stiffness: 280, damping: 28 }}
                  className="flex min-w-[350px] max-w-[540px] shrink-0 overflow-hidden pl-[5%] pr-[2%]"
                >
                  <NowPlayingPanel />
                </motion.div>
              )}
            </AnimatePresence>

            {/* Right Column: Animated Lyrics or Library/Queue */}
            <div className="relative min-w-0 flex-1 overflow-hidden pr-[4%]">
              <AnimatePresence mode="wait" initial={false}>
                {rightView === "lyrics" ? (
                  <motion.div
                    key="lyrics-pane"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full w-full"
                  >
                    <LyricsView />
                  </motion.div>
                ) : (
                  <motion.div
                    key="library-pane"
                    initial={{ opacity: 0, y: 10 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -10 }}
                    transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
                    className="h-full w-full"
                  >
                    <LibraryQueueView />
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </div>
        )}
      </main>

      {/* Focus Mode Floating Mini-Player Pill */}
      <AnimatePresence>
        {compactMode && activeSong && (
          <motion.div
            initial={{ opacity: 0, y: 14, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 14, scale: 0.95 }}
            transition={{ type: "spring", stiffness: 360, damping: 28 }}
            className="glass-pill fixed bottom-6 left-6 z-30 flex h-12 max-w-[300px] items-center gap-3 rounded-full pl-1.5 pr-2.5"
          >
            <button
              type="button"
              onClick={() => setCompactMode(false)}
              title="Expand player"
              className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
            >
              <div className="h-9 w-9 shrink-0 overflow-hidden rounded-full bg-white/10">
                {miniThumbUrl ? (
                  <img
                    src={miniThumbUrl}
                    alt={activeSong.title}
                    crossOrigin="anonymous"
                    className="h-full w-full object-cover"
                  />
                ) : (
                  <div className="flex h-full w-full items-center justify-center text-white/45">
                    <Music className="h-4 w-4" />
                  </div>
                )}
              </div>
              <div className="min-w-0 pr-1">
                <div className="truncate text-xs font-semibold text-white">
                  {activeSong.title}
                </div>
                <div className="truncate text-[10.5px] text-white/55">
                  {activeSong.artist || "Unknown Artist"}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => void togglePlay()}
              className="glass-button flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white"
              title={isPlaying ? "Pause" : "Play"}
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              )}
            </button>

            <button
              type="button"
              onClick={nextTrack}
              className="glass-button flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-white/80 hover:text-white"
              title="Next"
            >
              <SkipForward className="h-4 w-4 fill-current" />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Drag-and-Drop URL Overlay */}
      <AnimatePresence>
        {dragOver && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-md"
          >
            <div className="glass-panel flex flex-col items-center gap-3 rounded-3xl px-10 py-8 text-center">
              <Link2 className="h-8 w-8 text-white/90" />
              <div className="text-base font-semibold text-white">Drop link to process</div>
              <div className="text-xs text-white/55">
                YouTube, SoundCloud, Bandcamp &amp; more
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <BottomControls />
      <AddSongModal />
      <SettingsModal />
    </div>
  );
}

export function KashiApp() {
  return (
    <PlayerProvider>
      <UpdaterProvider>
        <KashiShell />
      </UpdaterProvider>
    </PlayerProvider>
  );
}
