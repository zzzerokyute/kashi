"use client";

import { useSyncExternalStore } from "react";
import { motion } from "motion/react";
import { ClipboardPaste, Loader2, Plus } from "lucide-react";
import { extractUrlsFromText } from "@/lib/format";
import { usePlayer } from "@/lib/player-store";
import { isMacPlatform } from "@/lib/utakit-client";

const noopSubscribe = () => () => {};

export function EmptyState() {
  const { backend, openAddModal, jobs } = usePlayer();
  const isMac = useSyncExternalStore(noopSubscribe, isMacPlatform, () => true);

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
    <div className="flex h-full w-full items-center justify-center px-8 pb-12">
      <motion.div
        initial={{ opacity: 0, y: 10 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ type: "spring", stiffness: 280, damping: 28 }}
        className="max-w-md text-center"
      >
        {hasActiveJob && (
          <Loader2 className="mx-auto mb-5 h-7 w-7 animate-spin text-white/80" />
        )}

        <h2 className="text-[28px] font-bold tracking-tight text-white">
          {hasActiveJob ? "Preparing your song…" : "Paste a link to listen"}
        </h2>
        <p className="mt-2.5 text-[14px] leading-relaxed text-white/55">
          Separates vocals & instrumental locally, syncs lyrics line-by-line, and builds romaji and translations.
        </p>

        <div className="mt-7 flex items-center justify-center gap-3">
          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => void handlePasteClipboard()}
            className="flex h-10 items-center gap-2 rounded-full bg-white px-5 text-xs font-semibold text-[#181615] shadow-lg transition-opacity hover:opacity-95"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            <span>Paste Link</span>
          </motion.button>

          <motion.button
            type="button"
            whileTap={{ scale: 0.96 }}
            onClick={() => openAddModal()}
            className="glass-pill glass-button flex h-10 items-center gap-1.5 rounded-full px-5 text-xs font-medium text-white"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Enter URL</span>
          </motion.button>
        </div>

        <p className="mt-5 text-[11.5px] text-white/40">
          Press <kbd className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white/75">{isMac ? "⌘V" : "Ctrl+V"}</kbd> anywhere to quick-add
          {backend.status === "starting" ? " · Starting local utakit server…" : ""}
        </p>
      </motion.div>
    </div>
  );
}
