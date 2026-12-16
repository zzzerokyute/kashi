"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { ChevronDown, Loader2, Music, Sparkles, X } from "lucide-react";
import { extractUrlsFromText } from "@/lib/format";
import { usePlayer } from "@/lib/player-store";

const TRANSLATE_OPTIONS = [
  { code: "", label: "No translation" },
  { code: "en", label: "English (en)" },
  { code: "id", label: "Indonesian (id)" },
  { code: "ja", label: "Japanese (ja)" },
  { code: "ko", label: "Korean (ko)" },
  { code: "zh", label: "Chinese (zh)" },
  { code: "es", label: "Spanish (es)" },
  { code: "fr", label: "French (fr)" },
];

export function AddSongModal() {
  const { addModalOpen, addModalInitialUrls, closeAddModal } = usePlayer();

  return (
    <AnimatePresence>
      {addModalOpen && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.2 }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-sm"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) closeAddModal();
          }}
        >
          <AddSongForm key={addModalInitialUrls} initialUrls={addModalInitialUrls} />
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function AddSongForm({ initialUrls }: { initialUrls: string }) {
  const {
    closeAddModal,
    defaultTranslateLang,
    setDefaultTranslateLang,
    submitUrls,
    backend,
    urlMetaMap,
    ensureUrlMeta,
  } = usePlayer();

  const [urlsText, setUrlsText] = useState(initialUrls);
  const [translateTo, setTranslateTo] = useState(defaultTranslateLang);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [lyricsText, setLyricsText] = useState("");
  const [forceRebuild, setForceRebuild] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedUrls = extractUrlsFromText(urlsText);
  const previewUrlsKey = parsedUrls.slice(0, 5).join("\n");

  // Debounced metadata prefetch when URLs are pasted/typed
  useEffect(() => {
    if (!previewUrlsKey) return;
    const urls = previewUrlsKey.split("\n");
    const timer = setTimeout(() => {
      for (const u of urls) {
        ensureUrlMeta(u);
      }
    }, 220);
    return () => clearTimeout(timer);
  }, [previewUrlsKey, ensureUrlMeta]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (parsedUrls.length === 0) {
      setError("Paste at least one valid http(s) URL from YouTube or yt-dlp supported sites.");
      return;
    }

    setSubmitting(true);
    setError(null);
    try {
      setDefaultTranslateLang(translateTo);
      await submitUrls(parsedUrls, {
        translateTo: translateTo || null,
        lyricsText: lyricsText.trim() || undefined,
        force: forceRebuild,
      });
      closeAddModal();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to submit URL");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <motion.form
      onSubmit={handleSubmit}
      initial={{ opacity: 0, scale: 0.94, y: 12 }}
      animate={{ opacity: 1, scale: 1, y: 0 }}
      exit={{ opacity: 0, scale: 0.95, y: 10 }}
      transition={{ type: "spring", stiffness: 380, damping: 28 }}
      className="glass-panel w-full max-w-lg rounded-3xl p-6 text-white"
    >
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold tracking-tight">Add Song from URL</h2>
          <p className="mt-0.5 text-xs text-white/60">
            Paste YouTube, SoundCloud, or Bandcamp links to separate stems, sync lyrics, and generate romaji.
          </p>
        </div>
        <button
          type="button"
          onClick={closeAddModal}
          className="glass-button flex h-7 w-7 items-center justify-center rounded-full bg-white/10 text-white/75 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <div className="mt-4 space-y-4">
        <div>
          <label className="mb-1.5 block text-xs font-medium text-white/80">
            Song URL(s)
          </label>
          <textarea
            autoFocus
            rows={2}
            value={urlsText}
            onChange={(e) => setUrlsText(e.target.value)}
            placeholder="https://www.youtube.com/watch?v=..."
            className="w-full resize-none rounded-2xl border border-white/15 bg-white/[0.07] px-3.5 py-2.5 text-xs leading-relaxed text-white placeholder:text-white/35 focus:border-white/35 focus:bg-white/[0.1] focus:outline-none"
          />

          {/* Live Prefetched Track Preview */}
          <AnimatePresence initial={false}>
            {parsedUrls.length > 0 && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-2.5 space-y-1.5 overflow-hidden"
              >
                {parsedUrls.slice(0, 3).map((url) => {
                  const meta = urlMetaMap[url];
                  return (
                    <div
                      key={url}
                      className="flex items-center gap-3 rounded-2xl bg-white/[0.06] p-2"
                    >
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-white/10">
                        {meta?.thumbnailUrl ? (
                          <img
                            src={meta.thumbnailUrl}
                            alt={meta.title}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="flex h-full w-full items-center justify-center text-white/35">
                            <Music className="h-4 w-4" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-semibold text-white">
                          {meta ? meta.title : "Fetching track info…"}
                        </div>
                        <div className="truncate text-[11px] text-white/50">
                          {meta?.artist || url}
                        </div>
                      </div>
                    </div>
                  );
                })}
                {parsedUrls.length > 3 && (
                  <p className="px-1 text-[11px] text-white/50">
                    +{parsedUrls.length - 3} more {parsedUrls.length - 3 === 1 ? "link" : "links"}
                  </p>
                )}
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center justify-between gap-4">
          <label className="text-xs font-medium text-white/80">
            Translate lyrics to
          </label>
          <select
            value={translateTo}
            onChange={(e) => setTranslateTo(e.target.value)}
            className="h-8 rounded-xl border border-white/15 bg-white/[0.09] px-3 text-xs text-white focus:border-white/35 focus:outline-none"
          >
            {TRANSLATE_OPTIONS.map((opt) => (
              <option key={opt.code} value={opt.code} className="bg-[#1e1c1c] text-white">
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        {/* Advanced collapsible */}
        <div>
          <button
            type="button"
            onClick={() => setShowAdvanced((s) => !s)}
            className="flex items-center gap-1.5 text-xs font-medium text-white/55 transition-colors hover:text-white/85"
          >
            <ChevronDown
              className={`h-3.5 w-3.5 transition-transform ${
                showAdvanced ? "rotate-180" : ""
              }`}
            />
            <span>Advanced options</span>
          </button>

          <AnimatePresence initial={false}>
            {showAdvanced && (
              <motion.div
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: "auto" }}
                exit={{ opacity: 0, height: 0 }}
                className="mt-2.5 space-y-3 overflow-hidden"
              >
                <div>
                  <label className="mb-1 block text-[11px] font-medium text-white/65">
                    Custom reference lyrics (optional, skips LRCLIB/ASR)
                  </label>
                  <textarea
                    rows={4}
                    value={lyricsText}
                    onChange={(e) => setLyricsText(e.target.value)}
                    placeholder="Paste .txt or .lrc lyrics here…"
                    className="w-full resize-none rounded-2xl border border-white/15 bg-white/[0.06] px-3 py-2 text-xs text-white placeholder:text-white/35 focus:border-white/35 focus:outline-none"
                  />
                </div>

                <label className="flex cursor-pointer items-center gap-2 text-xs text-white/75">
                  <input
                    type="checkbox"
                    checked={forceRebuild}
                    onChange={(e) => setForceRebuild(e.target.checked)}
                    className="h-3.5 w-3.5 rounded accent-white"
                  />
                  <span>Force re-process even if cached</span>
                </label>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        {error && (
          <div className="rounded-xl border border-red-400/25 bg-red-500/15 px-3 py-2 text-xs text-red-200">
            {error}
          </div>
        )}

        <div className="flex items-center justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={closeAddModal}
            className="rounded-full px-4 py-2 text-xs font-medium text-white/70 transition-colors hover:bg-white/10 hover:text-white"
          >
            Cancel
          </button>
          <motion.button
            type="submit"
            whileTap={{ scale: 0.96 }}
            disabled={submitting || backend.status !== "ready"}
            className="flex items-center gap-1.5 rounded-full bg-white px-5 py-2 text-xs font-semibold text-[#181615] shadow-md transition-opacity hover:opacity-95 disabled:opacity-45"
          >
            {submitting ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Sparkles className="h-3.5 w-3.5" />
            )}
            <span>
              {backend.status !== "ready"
                ? "Waiting for utakit…"
                : submitting
                  ? "Queueing…"
                  : "Process Song"}
            </span>
          </motion.button>
        </div>
      </div>
    </motion.form>
  );
}
