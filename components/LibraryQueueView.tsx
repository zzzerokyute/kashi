"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Music,
  Play,
  Plus,
  Search,
  Star,
} from "lucide-react";
import { STAGE_LABELS, formatTime, stageProgressPercent } from "@/lib/format";
import { usePlayer } from "@/lib/player-store";
import { songFileUrl } from "@/lib/utakit-client";

export function LibraryQueueView() {
  const {
    backend,
    songs,
    jobs,
    activeSongId,
    isPlaying,
    favorites,
    defaultTranslateLang,
    playSongById,
    toggleFavorite,
    setRightView,
    openAddModal,
    submitUrls,
  } = usePlayer();

  const [query, setQuery] = useState("");

  const filteredSongs = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return songs;
    return songs.filter(
      (s) =>
        s.title.toLowerCase().includes(q) ||
        (s.artist && s.artist.toLowerCase().includes(q)) ||
        (s.album && s.album.toLowerCase().includes(q)),
    );
  }, [songs, query]);

  const visibleJobs = useMemo(() => jobs.slice(0, 8), [jobs]);

  return (
    <div className="flex h-full w-full flex-col px-6 pb-20 pt-5 md:px-10">
      {/* Header & Search */}
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold tracking-tight text-white">
            Library & Queue
          </h2>
          <p className="text-xs text-white/50">
            {songs.length} {songs.length === 1 ? "song" : "songs"} stored locally
          </p>
        </div>

        <motion.button
          type="button"
          whileTap={{ scale: 0.94 }}
          onClick={() => openAddModal()}
          className="glass-pill glass-button flex h-8 items-center gap-1.5 rounded-full px-3.5 text-xs font-medium text-white"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add URL</span>
        </motion.button>
      </div>

      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/45" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Filter by title, artist, or album…"
          className="h-9 w-full rounded-xl border border-white/15 bg-white/[0.07] pl-9 pr-3 text-xs text-white placeholder:text-white/40 focus:border-white/35 focus:bg-white/[0.1] focus:outline-none"
        />
      </div>

      <div className="subtle-scrollbar mt-4 flex-1 space-y-5 overflow-y-auto overflow-x-hidden pr-1">
        {/* Processing Jobs */}
        <AnimatePresence initial={false}>
          {visibleJobs.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="space-y-2"
            >
              <div className="text-[11px] font-semibold uppercase tracking-wider text-white/45">
                Processing
              </div>
              <div className="space-y-2">
                {visibleJobs.map((job) => {
                  const isRunning = job.status === "queued" || job.status === "running";
                  const isDone = job.status === "completed";
                  const isFailed = job.status === "failed";
                  const pct = isDone
                    ? 100
                    : isRunning
                      ? stageProgressPercent(job.stage)
                      : 0;
                  const stageLabel =
                    (job.stage && STAGE_LABELS[job.stage]) ||
                    (job.status === "queued" ? "Queued…" : job.status);

                  return (
                    <motion.div
                      key={job.id}
                      layout
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="rounded-2xl border border-white/12 bg-white/[0.07] p-3"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-2">
                          {isRunning && (
                            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin text-white/85" />
                          )}
                          {isDone && (
                            <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                          )}
                          {isFailed && (
                            <AlertCircle className="h-3.5 w-3.5 shrink-0 text-red-300" />
                          )}
                          <span className="truncate text-xs font-medium text-white/90">
                            {job.url}
                          </span>
                        </div>
                        {isDone && job.song_id && (
                          <button
                            type="button"
                            onClick={() => {
                              void playSongById(job.song_id!, true);
                              setRightView("lyrics");
                            }}
                            className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-white/25"
                          >
                            Play
                          </button>
                        )}
                        {isFailed && (
                          <button
                            type="button"
                            onClick={() =>
                              void submitUrls([job.url], {
                                translateTo: defaultTranslateLang || null,
                                force: true,
                              })
                            }
                            className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white hover:bg-white/25"
                          >
                            Retry
                          </button>
                        )}
                      </div>

                      <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px] text-white/55">
                        <span
                          className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] line-clamp-3"
                          title={isFailed ? job.error || "Processing failed" : stageLabel}
                        >
                          {isFailed ? job.error || "Processing failed" : stageLabel}
                        </span>
                        {isRunning && <span className="shrink-0 tabular-nums">{pct}%</span>}
                      </div>

                      {isRunning && (
                        <div className="mt-2 h-1 w-full overflow-hidden rounded-full bg-white/15">
                          <motion.div
                            className="h-full rounded-full bg-white/85"
                            animate={{ width: `${pct}%` }}
                            transition={{ duration: 0.35, ease: "easeOut" }}
                          />
                        </div>
                      )}
                    </motion.div>
                  );
                })}
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {/* Songs List */}
        <div className="space-y-1.5">
          {filteredSongs.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-8 text-center text-xs text-white/50">
              {songs.length === 0
                ? "Your library is empty. Paste a YouTube link to get started."
                : "No songs match your filter."}
            </div>
          ) : (
            filteredSongs.map((song) => {
              const isCurrent = song.id === activeSongId;
              const isFav = favorites.has(song.id);
              const thumbUrl =
                song.files.thumbnail && backend.baseUrl
                  ? songFileUrl(backend.baseUrl, song.id, song.files.thumbnail)
                  : null;

              return (
                <motion.div
                  key={song.id}
                  layout
                  whileTap={{ scale: 0.99 }}
                  onClick={() => {
                    void playSongById(song.id, true);
                    setRightView("lyrics");
                  }}
                  className={`group flex cursor-pointer items-center gap-3 rounded-2xl p-2 transition-colors ${
                    isCurrent
                      ? "bg-white/[0.16] ring-1 ring-white/20"
                      : "hover:bg-white/[0.09]"
                  }`}
                >
                  {/* Thumbnail */}
                  <div className="relative h-11 w-11 shrink-0 overflow-hidden rounded-xl bg-white/10">
                    {thumbUrl ? (
                      <img
                        src={thumbUrl}
                        alt={song.title}
                        crossOrigin="anonymous"
                        className="h-full w-full object-cover"
                      />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-white/40">
                        <Music className="h-4 w-4" />
                      </div>
                    )}

                    {/* Playing EQ or hover play icon */}
                    <div
                      className={`absolute inset-0 flex items-center justify-center bg-black/45 transition-opacity ${
                        isCurrent && isPlaying
                          ? "opacity-100"
                          : "opacity-0 group-hover:opacity-100"
                      }`}
                    >
                      {isCurrent && isPlaying ? (
                        <div className="flex h-3.5 items-end gap-0.5">
                          <span className="animate-eq-1 h-full w-0.5 origin-bottom rounded-full bg-white" />
                          <span className="animate-eq-2 h-full w-0.5 origin-bottom rounded-full bg-white" />
                          <span className="animate-eq-3 h-full w-0.5 origin-bottom rounded-full bg-white" />
                        </div>
                      ) : (
                        <Play className="ml-0.5 h-4 w-4 fill-white text-white" />
                      )}
                    </div>
                  </div>

                  {/* Metadata */}
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-semibold text-white">
                        {song.title}
                      </span>
                      {song.language && (
                        <span className="shrink-0 rounded-md bg-white/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white/75">
                          {song.language}
                        </span>
                      )}
                    </div>
                    <p className="truncate text-xs text-white/55">
                      {song.artist || "Unknown Artist"}
                      {song.album ? ` — ${song.album}` : ""}
                    </p>
                  </div>

                  {/* Right meta: Favorite + Duration */}
                  <div className="flex shrink-0 items-center gap-2.5 pr-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavorite(song.id);
                      }}
                      className={`rounded-full p-1 transition-opacity ${
                        isFav
                          ? "opacity-100 text-white"
                          : "opacity-0 text-white/45 hover:text-white group-hover:opacity-100"
                      }`}
                      title={isFav ? "Remove favorite" : "Favorite"}
                    >
                      <Star className={`h-3.5 w-3.5 ${isFav ? "fill-white" : ""}`} />
                    </button>

                    <span className="w-10 text-right text-[11px] font-medium text-white/45 tabular-nums">
                      {song.duration ? formatTime(song.duration) : "--:--"}
                    </span>
                  </div>
                </motion.div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
