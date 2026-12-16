"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  Music,
  Play,
  Search,
  Star,
  Trash2,
} from "lucide-react";
import { STAGE_LABELS, formatTime, stageProgressPercent } from "@/lib/format";
import { usePlayer } from "@/lib/player-store";
import { isTauriEnvironment, songFileUrl } from "@/lib/utakit-client";

export function LibraryQueueView() {
  const {
    backend,
    songs,
    jobs,
    urlMetaMap,
    activeSongId,
    isPlaying,
    favorites,
    defaultTranslateLang,
    playSongById,
    toggleFavorite,
    deleteSong,
    setRightView,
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

  const visibleJobs = useMemo(() => {
    const songIds = new Set(songs.map((s) => s.id));
    const sorted = [...jobs].sort((a, b) => b.created_at - a.created_at);
    const seenUrls = new Set<string>();
    const deduped = [];
    for (const job of sorted) {
      if (seenUrls.has(job.url)) continue;
      seenUrls.add(job.url);
      if (job.status === "completed" && job.song_id && songIds.has(job.song_id)) {
        continue;
      }
      deduped.push(job);
      if (deduped.length >= 8) break;
    }
    return deduped;
  }, [jobs, songs]);

  return (
    <div className="flex h-full w-full flex-col px-4 pb-24 pt-10 md:px-8">
      {/* Clean Apple Music Header & Pill Search */}
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-[22px] font-bold tracking-tight text-white">Library</h2>
        <span className="text-xs font-medium text-white/45">
          {songs.length} {songs.length === 1 ? "song" : "songs"}
        </span>
      </div>

      <div className="relative mt-4">
        <Search className="pointer-events-none absolute left-3.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-white/45" />
        <input
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search songs, artists, albums"
          className="h-9 w-full rounded-full bg-white/[0.08] pl-9 pr-4 text-xs text-white placeholder:text-white/40 transition-colors focus:bg-white/[0.13] focus:outline-none"
        />
      </div>

      <div className="subtle-scrollbar mt-6 flex-1 space-y-6 overflow-y-auto overflow-x-hidden pr-1">
        {/* Processing Jobs */}
        <AnimatePresence initial={false}>
          {visibleJobs.length > 0 && (
            <motion.div
              initial={{ opacity: 0, y: -6 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -6 }}
              className="space-y-2"
            >
              <div className="px-1 text-[11px] font-semibold uppercase tracking-wider text-white/40">
                Processing
              </div>
              <div className="space-y-1.5">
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

                  const matchedSong = job.song_id
                    ? songs.find((s) => s.id === job.song_id)
                    : undefined;
                  const meta = urlMetaMap[job.url];
                  const displayTitle = matchedSong?.title || meta?.title || job.url;
                  const displayThumb =
                    matchedSong?.files.thumbnail && backend.baseUrl
                      ? songFileUrl(backend.baseUrl, matchedSong.id, matchedSong.files.thumbnail)
                      : meta?.thumbnailUrl || null;

                  return (
                    <motion.div
                      key={job.id}
                      layout
                      initial={{ opacity: 0, scale: 0.98 }}
                      animate={{ opacity: 1, scale: 1 }}
                      className="rounded-2xl bg-white/[0.06] p-3"
                    >
                      <div className="flex items-center gap-3">
                        <div className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-white/10">
                          {displayThumb ? (
                            <img
                              src={displayThumb}
                              alt={displayTitle}
                              className="h-full w-full object-cover"
                            />
                          ) : (
                            <div className="flex h-full w-full items-center justify-center text-white/40">
                              <Music className="h-4 w-4" />
                            </div>
                          )}
                          <div className="absolute inset-0 flex items-center justify-center bg-black/35">
                            {isRunning && (
                              <Loader2 className="h-4 w-4 animate-spin text-white" />
                            )}
                            {isDone && (
                              <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                            )}
                            {isFailed && (
                              <AlertCircle className="h-4 w-4 text-red-300" />
                            )}
                          </div>
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex items-center justify-between gap-2">
                            <span className="truncate text-[13px] font-semibold text-white">
                              {displayTitle}
                            </span>
                            {isDone && job.song_id && (
                              <button
                                type="button"
                                onClick={() => {
                                  void playSongById(job.song_id!, true);
                                  setRightView("lyrics");
                                }}
                                className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-white/25"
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
                                className="shrink-0 rounded-full bg-white/15 px-2.5 py-0.5 text-[11px] font-medium text-white transition-colors hover:bg-white/25"
                              >
                                Retry
                              </button>
                            )}
                          </div>

                          <div className="mt-0.5 flex items-center justify-between gap-2 text-[11px] text-white/55">
                            <span
                              className="min-w-0 flex-1 break-words [overflow-wrap:anywhere] line-clamp-2"
                              title={isFailed ? job.error || "Processing failed" : stageLabel}
                            >
                              {isFailed ? job.error || "Processing failed" : stageLabel}
                            </span>
                            {isRunning && <span className="shrink-0 tabular-nums">{pct}%</span>}
                          </div>
                        </div>
                      </div>

                      {isRunning && (
                        <div className="mt-2.5 h-1 w-full overflow-hidden rounded-full bg-white/15">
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
        <div className="space-y-1">
          {filteredSongs.length === 0 ? (
            <div className="py-16 text-center text-sm text-white/45">
              {songs.length === 0
                ? "No songs yet — click + or press ⌘V to add a link."
                : "No songs match your search."}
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
                  className={`group flex cursor-pointer items-center gap-3.5 rounded-2xl px-2.5 py-2 transition-colors ${
                    isCurrent ? "bg-white/[0.14]" : "hover:bg-white/[0.08]"
                  }`}
                >
                  {/* Thumbnail */}
                  <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-white/10">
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
                      <span className="truncate text-[14px] font-semibold text-white">
                        {song.title}
                      </span>
                      {song.language && (
                        <span className="shrink-0 rounded-md bg-white/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase text-white/65">
                          {song.language}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 truncate text-[12.5px] text-white/55">
                      {song.artist || "Unknown Artist"}
                      {song.album ? ` — ${song.album}` : ""}
                    </p>
                  </div>

                  {/* Right meta: Favorite, Delete + Duration */}
                  <div className="flex shrink-0 items-center gap-2 pr-1">
                    {isTauriEnvironment() && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void deleteSong(song.id);
                        }}
                        className="rounded-full p-1 text-white/40 opacity-0 transition-opacity hover:text-red-300 group-hover:opacity-100"
                        title="Delete song"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    )}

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

                    <span className="w-10 text-right text-[12px] font-medium text-white/45 tabular-nums">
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
