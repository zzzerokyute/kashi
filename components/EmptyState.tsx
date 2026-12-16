"use client";

import { motion } from "motion/react";
import { ClipboardPaste, Loader2, Music2, Plus } from "lucide-react";
import { extractUrlsFromText } from "@/lib/format";
import { usePlayer } from "@/lib/player-store";

export function EmptyState() {
  const { backend, openAddModal, jobs } = usePlayer();

  const hasActiveJob = jobs.some((j) => j.status === "queued" || j.status === "running");

  const handlePasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      const urls = extractUrlsFromText(text);
      openAddModal(urls.length > 0 ? urls.join("\n") : text.trim());
    } catch {
      openAddModal();
    }
  };

  return (
    <div className="flex h-full w-full items-center justify-center px-6">
      <motion.div
        initial={{ opacity: 0, y: 12, scale: 0.97 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: "spring", stiffness: 300, damping: 28 }}
        className="glass-panel max-w-md rounded-3xl p-8 text-center"
      >
        <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-white/10 ring-1 ring-white/15">
          {hasActiveJob ? (
            <Loader2 className="h-6 w-6 animate-spin text-white/90" />
          ) : (
            <Music2 className="h-6 w-6 text-white/90" />
          )}
        </div>

        <h2 className="mt-5 text-xl font-semibold tracking-tight text-white">
          {hasActiveJob ? "Preparing your first song…" : "Paste a YouTube link to begin"}
        </h2>
        <p className="mt-2 text-xs leading-relaxed text-white/60">
          Kashi separates vocals & instrumental stems locally, syncs lyrics line-by-line, and builds romaji, IPA, and translations.
        </p>

        <div className="mt-6 flex items-center justify-center gap-2.5">
          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => void handlePasteClipboard()}
            className="flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-[#181615] shadow-md transition-opacity hover:opacity-95"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            <span>Paste Link</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.95 }}
            onClick={() => openAddModal()}
            className="glass-pill glass-button flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-medium text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Enter URL</span>
          </motion.button>
        </div>

        <p className="mt-4 text-[11px] text-white/40">
          Tip: Press <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/75">⌘V</kbd> anywhere to quick-add a link
          {backend.status === "starting" ? " · Starting local utakit server…" : ""}
        </p>
      </motion.div>
    </div>
  );
}
