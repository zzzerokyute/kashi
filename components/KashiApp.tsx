"use client";

import { useEffect } from "react";
import { AnimatePresence, motion } from "motion/react";
import { extractUrlsFromText } from "@/lib/format";
import { PlayerProvider, usePlayer } from "@/lib/player-store";
import { AddSongModal } from "./AddSongModal";
import { AmbientBackground } from "./AmbientBackground";
import { BottomControls } from "./BottomControls";
import { EmptyState } from "./EmptyState";
import { LibraryQueueView } from "./LibraryQueueView";
import { LyricsView } from "./LyricsView";
import { NowPlayingPanel } from "./NowPlayingPanel";
import { TopBar } from "./TopBar";

function KashiShell() {
  const {
    songs,
    activeSong,
    rightView,
    compactMode,
    addModalOpen,
    settingsOpen,
    togglePlay,
    seek,
    getTimeSnapshot,
    volume,
    setVolume,
    toggleMute,
    openAddModal,
  } = usePlayer();

  // Global keyboard shortcuts (Space, Arrows, Mute, Cmd/Ctrl+V)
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
    togglePlay,
    seek,
    getTimeSnapshot,
    volume,
    setVolume,
    toggleMute,
    openAddModal,
  ]);

  const showEmptyState = songs.length === 0 && !activeSong && rightView === "lyrics";

  return (
    <div className="relative flex h-screen w-screen flex-col overflow-hidden">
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

      <BottomControls />
      <AddSongModal />
    </div>
  );
}

export function KashiApp() {
  return (
    <PlayerProvider>
      <KashiShell />
    </PlayerProvider>
  );
}
