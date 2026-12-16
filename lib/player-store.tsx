"use client";

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { StemAudioEngine, type AudioClockSnapshot } from "./audio-engine";
import { DEFAULT_PALETTE, extractPaletteFromImage, type AmbientPalette } from "./color-extract";
import type {
  BackendInfo,
  HealthResponse,
  JobCreateRequest,
  JobRecord,
  LyricLine,
  LyricsDisplayPrefs,
  RepeatMode,
  RightPanelView,
  Song,
  SongSummary,
} from "./types";
import {
  createJob,
  deleteSongLocal,
  exportSong,
  getHealth,
  getJob,
  getLocalSong,
  getSong,
  isTauriEnvironment,
  listJobs,
  listLocalSongs,
  listSongs,
  resolveBackendInfo,
  restartTauriBackend,
  songFileUrl,
  subscribeJobEvents,
} from "./utakit-client";
import { prefetchUrlMetadata, type UrlMetadata } from "./url-meta";

const FAVORITES_KEY = "kashi.favorites.v1";
const LYRICS_PREFS_KEY = "kashi.lyricsPrefs.v1";
const VOLUME_KEY = "kashi.volume.v1";
const VOCAL_LEVEL_KEY = "kashi.vocalLevel.v1";
const TRANSLATE_LANG_KEY = "kashi.defaultTranslateLang.v1";

const DEFAULT_LYRICS_PREFS: LyricsDisplayPrefs = {
  primary: "native",
  showSecondaryPair: true,
  showTranslation: false,
  translationLang: "en",
  showIpa: false,
};

interface PlayerContextValue {
  backend: BackendInfo;
  health: HealthResponse | null;
  libraryLoaded: boolean;
  songs: SongSummary[];
  activeSong: Song | null;
  activeSongId: string | null;
  palette: AmbientPalette;
  jobs: JobRecord[];
  urlMetaMap: Record<string, UrlMetadata>;
  ensureUrlMeta: (url: string) => void;
  isPlaying: boolean;
  isLoadingAudio: boolean;
  hasStems: boolean;
  audioError: string | null;
  volume: number;
  muted: boolean;
  vocalLevel: number;
  shuffle: boolean;
  repeat: RepeatMode;
  favorites: Set<string>;
  lyricsPrefs: LyricsDisplayPrefs;
  defaultTranslateLang: string;
  rightView: RightPanelView;
  compactMode: boolean;
  addModalOpen: boolean;
  addModalInitialUrls: string;
  settingsOpen: boolean;
  setRightView: (view: RightPanelView) => void;
  setCompactMode: (compact: boolean) => void;
  openAddModal: (initialUrls?: string) => void;
  closeAddModal: () => void;
  setSettingsOpen: (open: boolean) => void;
  playSongById: (songId: string, autoplay?: boolean) => Promise<void>;
  togglePlay: () => Promise<void>;
  seek: (time: number) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  setVocalLevel: (level: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  toggleFavorite: (songId: string) => void;
  updateLyricsPrefs: (patch: Partial<LyricsDisplayPrefs>) => void;
  setDefaultTranslateLang: (lang: string) => void;
  submitUrls: (
    urls: string[],
    options: { translateTo: string | null; lyricsText?: string; force?: boolean },
  ) => Promise<void>;
  triggerExport: (songId: string, formats: string[], translationLang?: string | null) => Promise<string[]>;
  deleteSong: (songId: string) => Promise<void>;
  refreshLibrary: () => Promise<void>;
  restartBackend: () => Promise<void>;
  subscribeTime: (listener: (snap: AudioClockSnapshot) => void) => () => void;
  getTimeSnapshot: () => AudioClockSnapshot;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

const storageListeners = new Map<string, Set<() => void>>();
const storageSnapshotCache = new Map<string, { raw: string | null; parsed: unknown }>();
const EMPTY_FAVORITES: string[] = [];

function notifyStorageKey(key: string): void {
  const listeners = storageListeners.get(key);
  if (!listeners) return;
  for (const fn of listeners) {
    fn();
  }
}

function readStoredSnapshot<T>(key: string, fallback: T): T {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    const cached = storageSnapshotCache.get(key);
    if (cached && cached.raw === raw) {
      return cached.parsed as T;
    }
    if (!raw) {
      storageSnapshotCache.set(key, { raw, parsed: fallback });
      return fallback;
    }
    const parsedRaw = JSON.parse(raw) as T;
    const value =
      typeof fallback === "object" &&
      fallback !== null &&
      !Array.isArray(fallback) &&
      typeof parsedRaw === "object" &&
      parsedRaw !== null
        ? { ...fallback, ...parsedRaw }
        : parsedRaw;
    storageSnapshotCache.set(key, { raw, parsed: value });
    return value;
  } catch {
    return fallback;
  }
}

function useStoredValue<T>(
  key: string,
  fallback: T,
): [T, (next: T | ((prev: T) => T)) => void] {
  const value = useSyncExternalStore(
    (onStoreChange) => {
      let set = storageListeners.get(key);
      if (!set) {
        set = new Set();
        storageListeners.set(key, set);
      }
      set.add(onStoreChange);

      const handleWindowStorage = (e: StorageEvent) => {
        if (e.key === key) onStoreChange();
      };
      window.addEventListener("storage", handleWindowStorage);

      return () => {
        set?.delete(onStoreChange);
        window.removeEventListener("storage", handleWindowStorage);
      };
    },
    () => readStoredSnapshot(key, fallback),
    () => fallback,
  );

  const setValue = useCallback(
    (next: T | ((prev: T) => T)) => {
      const current = readStoredSnapshot(key, fallback);
      const resolved =
        typeof next === "function" ? (next as (prev: T) => T)(current) : next;
      const serialized = JSON.stringify(resolved);
      window.localStorage.setItem(key, serialized);
      storageSnapshotCache.set(key, { raw: serialized, parsed: resolved });
      notifyStorageKey(key);
    },
    [key, fallback],
  );

  return [value, setValue];
}

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const engineRef = useRef<StemAudioEngine | null>(null);
  if (!engineRef.current && typeof window !== "undefined") {
    engineRef.current = new StemAudioEngine();
  }

  const [backend, setBackend] = useState<BackendInfo>({
    baseUrl: "",
    status: "starting",
    error: null,
    dataDir: "",
    launchMode: "",
  });
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [libraryLoaded, setLibraryLoaded] = useState(false);
  const [songs, setSongs] = useState<SongSummary[]>([]);
  const [activeSongId, setActiveSongId] = useState<string | null>(null);
  const [activeSong, setActiveSong] = useState<Song | null>(null);
  const [palette, setPalette] = useState<AmbientPalette>(DEFAULT_PALETTE);
  const [jobs, setJobs] = useState<JobRecord[]>([]);
  const [urlMetaMap, setUrlMetaMap] = useState<Record<string, UrlMetadata>>({});
  const requestedMetaUrlsRef = useRef(new Set<string>());

  const [isPlaying, setIsPlaying] = useState(false);
  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [hasStems, setHasStems] = useState(false);
  const [audioError, setAudioError] = useState<string | null>(null);

  const [volume, setVolumeState] = useStoredValue<number>(VOLUME_KEY, 0.85);
  const [muted, setMutedState] = useState(false);
  const [vocalLevel, setVocalLevelState] = useStoredValue<number>(VOCAL_LEVEL_KEY, 1.0);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState<RepeatMode>("off");

  const [favoriteIds, setFavoriteIds] = useStoredValue<string[]>(
    FAVORITES_KEY,
    EMPTY_FAVORITES,
  );
  const favorites = useMemo(() => new Set(favoriteIds), [favoriteIds]);
  const [lyricsPrefs, setLyricsPrefs] = useStoredValue<LyricsDisplayPrefs>(
    LYRICS_PREFS_KEY,
    DEFAULT_LYRICS_PREFS,
  );
  const [defaultTranslateLang, setDefaultTranslateLangState] = useStoredValue<string>(
    TRANSLATE_LANG_KEY,
    "en",
  );

  const [rightView, setRightView] = useState<RightPanelView>("lyrics");
  const [compactMode, setCompactMode] = useState(false);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addModalInitialUrls, setAddModalInitialUrls] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const songCacheRef = useRef(new Map<string, Song>());
  const sseUnsubscribersRef = useRef(new Map<string, () => void>());
  const activeSongIdRef = useRef<string | null>(null);
  activeSongIdRef.current = activeSongId;

  // Sync audio engine state
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setVolume(volume);
    engine.setMuted(muted);
    engine.setVocalLevel(vocalLevel);

    const unsubState = engine.subscribeState((state) => {
      setIsPlaying(state.isPlaying);
      setIsLoadingAudio(state.isLoading);
      setHasStems(state.hasStems);
      setAudioError(state.error);
    });

    return () => {
      unsubState();
    };
  }, [volume, muted, vocalLevel]);

  useEffect(() => {
    const teardownClient = () => {
      engineRef.current?.destroy();
      for (const unsub of sseUnsubscribersRef.current.values()) {
        unsub();
      }
      sseUnsubscribersRef.current.clear();
      if (typeof navigator !== "undefined" && "mediaSession" in navigator) {
        navigator.mediaSession.metadata = null;
        navigator.mediaSession.playbackState = "none";
      }
    };

    window.addEventListener("beforeunload", teardownClient);
    window.addEventListener("pagehide", teardownClient);

    let unlistenClose: (() => void) | undefined;
    if (isTauriEnvironment()) {
      void import("@tauri-apps/api/window")
        .then(({ getCurrentWindow }) =>
          getCurrentWindow().onCloseRequested(() => {
            teardownClient();
          }),
        )
        .then((unlisten) => {
          unlistenClose = unlisten;
        })
        .catch(() => {
          // ignore if window API unavailable
        });
    }

    return () => {
      window.removeEventListener("beforeunload", teardownClient);
      window.removeEventListener("pagehide", teardownClient);
      unlistenClose?.();
      teardownClient();
    };
  }, []);

  const ensureUrlMeta = useCallback((url: string) => {
    if (!url || requestedMetaUrlsRef.current.has(url)) return;
    requestedMetaUrlsRef.current.add(url);
    void prefetchUrlMetadata(url).then((meta) => {
      if (meta) {
        setUrlMetaMap((prev) => (prev[url] ? prev : { ...prev, [url]: meta }));
      }
    });
  }, []);

  const refreshLibrary = useCallback(async (baseOverride?: string) => {
    const base = baseOverride || backend.baseUrl;
    if (!base) return;
    try {
      const [fetchedSongs, fetchedJobs] = await Promise.all([
        listSongs(base),
        listJobs(base).catch(() => [] as JobRecord[]),
      ]);
      setSongs(fetchedSongs);
      setLibraryLoaded(true);
      setJobs(fetchedJobs);
      for (const job of fetchedJobs.slice(0, 8)) {
        ensureUrlMeta(job.url);
      }
    } catch {
      // ignore transient network errors
    }
  }, [backend.baseUrl, ensureUrlMeta]);

  // Instant local library hydration on Tauri mount (<5ms, before utakit finishes booting)
  useEffect(() => {
    if (!isTauriEnvironment()) return;
    let cancelled = false;
    void listLocalSongs()
      .then((localSongs) => {
        if (cancelled) return;
        setSongs((prev) => (prev.length > 0 ? prev : localSongs));
        setLibraryLoaded(true);
      })
      .catch(() => {
        if (!cancelled) setLibraryLoaded(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // Poll Tauri backend status until ready
  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;

    const poll = async () => {
      try {
        const info = await resolveBackendInfo();
        if (cancelled) return;
        setBackend(info);

        if (info.status === "ready" && info.baseUrl) {
          try {
            const h = await getHealth(info.baseUrl);
            if (!cancelled) setHealth(h);
          } catch {
            // health probe optional if still warming
          }
          await refreshLibrary(info.baseUrl);
          return;
        }

        if (info.status === "starting") {
          timer = setTimeout(poll, 450);
        }
      } catch (err) {
        if (!cancelled) {
          setBackend((prev) => ({
            ...prev,
            status: "error",
            error: err instanceof Error ? err.message : "Failed to connect to backend",
          }));
        }
      }
    };

    void poll();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [refreshLibrary]);

  const playSongById = useCallback(
    async (songId: string, autoplay = true) => {
      if ((!backend.baseUrl && !isTauriEnvironment()) || !engineRef.current) return;
      setActiveSongId(songId);
      setIsLoadingAudio(true);

      try {
        let song = songCacheRef.current.get(songId);
        if (!song) {
          song = isTauriEnvironment()
            ? await getLocalSong(songId)
            : await getSong(backend.baseUrl, songId);
          songCacheRef.current.set(songId, song);
        }
        setActiveSong(song);

        // Auto-pick available translation language if current one is missing
        const availableLangs = new Set<string>();
        for (const line of song.lines) {
          for (const key of Object.keys(line.translation || {})) {
            availableLangs.add(key);
          }
        }
        if (availableLangs.size > 0) {
          setLyricsPrefs((prev) => {
            if (availableLangs.has(prev.translationLang)) return prev;
            return { ...prev, translationLang: Array.from(availableLangs)[0] };
          });
        }

        if (song.files.thumbnail) {
          const thumbUrl = songFileUrl(backend.baseUrl, song.id, song.files.thumbnail);
          void extractPaletteFromImage(thumbUrl, song.id).then((extracted) => {
            if (activeSongIdRef.current === song!.id) {
              setPalette(extracted);
            }
          });
        } else {
          setPalette(DEFAULT_PALETTE);
        }

        await engineRef.current.load(song, backend.baseUrl, autoplay);
      } catch (err) {
        setIsLoadingAudio(false);
        setAudioError(err instanceof Error ? err.message : "Failed to load song");
      }
    },
    [backend.baseUrl, setLyricsPrefs],
  );

  // Auto-select first song on initial library load if none is active
  useEffect(() => {
    if (!activeSongId && songs.length > 0 && (isTauriEnvironment() || backend.status === "ready")) {
      void playSongById(songs[0].id, false);
    }
  }, [songs, activeSongId, backend.status, playSongById]);

  const nextTrack = useCallback(() => {
    if (songs.length === 0) return;
    if (repeat === "one" && activeSongId) {
      engineRef.current?.seek(0);
      void engineRef.current?.play();
      return;
    }

    const currentIdx = songs.findIndex((s) => s.id === activeSongId);
    if (shuffle && songs.length > 1) {
      let nextIdx = currentIdx;
      while (nextIdx === currentIdx) {
        nextIdx = Math.floor(Math.random() * songs.length);
      }
      void playSongById(songs[nextIdx].id, true);
      return;
    }

    const nextIdx = currentIdx + 1;
    if (nextIdx < songs.length) {
      void playSongById(songs[nextIdx].id, true);
    } else if (repeat === "all") {
      void playSongById(songs[0].id, true);
    }
  }, [songs, activeSongId, repeat, shuffle, playSongById]);

  const prevTrack = useCallback(() => {
    if (songs.length === 0) return;
    const snap = engineRef.current?.getSnapshot();
    if (snap && snap.currentTime > 3) {
      engineRef.current?.seek(0);
      return;
    }
    const currentIdx = songs.findIndex((s) => s.id === activeSongId);
    const prevIdx = currentIdx <= 0 ? songs.length - 1 : currentIdx - 1;
    void playSongById(songs[prevIdx].id, true);
  }, [songs, activeSongId, playSongById]);

  // Wire track end -> auto-advance
  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    return engine.onEnded(() => {
      nextTrack();
    });
  }, [nextTrack]);

  const togglePlay = useCallback(async () => {
    await engineRef.current?.togglePlay();
  }, []);

  const seek = useCallback((time: number) => {
    engineRef.current?.seek(time);
  }, []);

  const setVolume = useCallback((vol: number) => {
    const clamped = Math.max(0, Math.min(1, vol));
    setVolumeState(clamped);
    setMutedState(false);
    engineRef.current?.setVolume(clamped);
    engineRef.current?.setMuted(false);
  }, [setVolumeState]);

  const toggleMute = useCallback(() => {
    setMutedState((prev) => {
      const next = !prev;
      engineRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const setVocalLevel = useCallback((level: number) => {
    const clamped = Math.max(0, Math.min(1, level));
    setVocalLevelState(clamped);
    engineRef.current?.setVocalLevel(clamped);
  }, [setVocalLevelState]);

  const toggleShuffle = useCallback(() => setShuffle((s) => !s), []);

  const cycleRepeat = useCallback(() => {
    setRepeat((r) => (r === "off" ? "all" : r === "all" ? "one" : "off"));
  }, []);

  const toggleFavorite = useCallback((songId: string) => {
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (next.has(songId)) {
        next.delete(songId);
      } else {
        next.add(songId);
      }
      return Array.from(next);
    });
  }, [setFavoriteIds]);

  const updateLyricsPrefs = useCallback((patch: Partial<LyricsDisplayPrefs>) => {
    setLyricsPrefs((prev) => ({ ...prev, ...patch }));
  }, [setLyricsPrefs]);

  const setDefaultTranslateLang = useCallback((lang: string) => {
    setDefaultTranslateLangState(lang);
  }, [setDefaultTranslateLangState]);

  const openAddModal = useCallback((initialUrls = "") => {
    setAddModalInitialUrls(initialUrls);
    setAddModalOpen(true);
  }, []);

  const closeAddModal = useCallback(() => {
    setAddModalOpen(false);
    setAddModalInitialUrls("");
  }, []);

  const attachJobStream = useCallback(
    (jobId: string, baseUrl: string, autoPlayIfIdle: boolean) => {
      if (sseUnsubscribersRef.current.has(jobId)) return;

      const unsub = subscribeJobEvents(baseUrl, jobId, {
        onEvent: (event) => {
          const isCompleteStage =
            event.stage === "complete" &&
            (event.status === "completed" || event.status === "skipped");

          setJobs((prev) =>
            prev.map((j) =>
              j.id === jobId
                ? {
                    ...j,
                    status: isCompleteStage ? "completed" : "running",
                    stage: event.stage ?? j.stage,
                    song_id: event.song_id ?? j.song_id,
                  }
                : j,
            ),
          );

          if (isCompleteStage) {
            if (event.song_id) {
              songCacheRef.current.delete(event.song_id);
            }
            void refreshLibrary(baseUrl);
          }
        },
        onTerminal: (event) => {
          sseUnsubscribersRef.current.delete(jobId);
          setJobs((prev) =>
            prev.map((j) =>
              j.id === jobId
                ? {
                    ...j,
                    status: event.status,
                    stage: event.status === "completed" ? "complete" : j.stage,
                    song_id: event.song_id ?? j.song_id,
                    error: event.error ?? null,
                  }
                : j,
            ),
          );
          if (event.status === "completed") {
            if (event.song_id) {
              songCacheRef.current.delete(event.song_id);
            }
            void refreshLibrary(baseUrl);
            if (autoPlayIfIdle && event.song_id && !activeSongIdRef.current) {
              void playSongById(event.song_id, true);
              setRightView("lyrics");
            }
          }
        },
        onError: () => {
          const cleanup = sseUnsubscribersRef.current.get(jobId);
          cleanup?.();
          sseUnsubscribersRef.current.delete(jobId);
          void getJob(baseUrl, jobId)
            .then((fresh) => {
              setJobs((prev) => prev.map((j) => (j.id === jobId ? fresh : j)));
              if (fresh.status === "completed") {
                if (fresh.song_id) {
                  songCacheRef.current.delete(fresh.song_id);
                }
                void refreshLibrary(baseUrl);
                if (autoPlayIfIdle && fresh.song_id && !activeSongIdRef.current) {
                  void playSongById(fresh.song_id, true);
                  setRightView("lyrics");
                }
              }
            })
            .catch(() => {
              // fallback poller will reconcile
            });
        },
      });

      sseUnsubscribersRef.current.set(jobId, unsub);
    },
    [playSongById, refreshLibrary],
  );

  useEffect(() => {
    const unsubs = sseUnsubscribersRef.current;
    return () => {
      for (const unsub of unsubs.values()) {
        unsub();
      }
      unsubs.clear();
    };
  }, []);

  // Re-attach SSE streams for any active jobs discovered via refreshLibrary
  useEffect(() => {
    if (!backend.baseUrl) return;
    for (const job of jobs) {
      if (
        (job.status === "queued" || job.status === "running") &&
        !sseUnsubscribersRef.current.has(job.id)
      ) {
        attachJobStream(job.id, backend.baseUrl, false);
      }
    }
  }, [jobs, backend.baseUrl, attachJobStream]);

  // Fallback poller while any job is active so completion is never missed
  const hasActiveJobs = jobs.some((j) => j.status === "queued" || j.status === "running");
  useEffect(() => {
    if (!backend.baseUrl || !hasActiveJobs) return;
    const base = backend.baseUrl;

    const timer = setInterval(() => {
      void listJobs(base)
        .then((freshJobs) => {
          let completedSongId: string | null = null;
          let anyFinished = false;

          setJobs((prev) => {
            const prevMap = new Map(prev.map((j) => [j.id, j]));
            for (const fj of freshJobs) {
              const old = prevMap.get(fj.id);
              if (
                old &&
                (old.status === "queued" || old.status === "running") &&
                fj.status === "completed"
              ) {
                anyFinished = true;
                if (fj.song_id) {
                  songCacheRef.current.delete(fj.song_id);
                  if (!completedSongId) completedSongId = fj.song_id;
                }
              }
            }
            return freshJobs;
          });

          if (anyFinished) {
            void listSongs(base).then((fetchedSongs) => {
              setSongs(fetchedSongs);
              if (completedSongId && !activeSongIdRef.current) {
                void playSongById(completedSongId, true);
                setRightView("lyrics");
              }
            });
          }
        })
        .catch(() => {
          // ignore transient poll error
        });
    }, 1500);

    return () => clearInterval(timer);
  }, [backend.baseUrl, hasActiveJobs, playSongById]);

  const submitUrls = useCallback(
    async (
      urls: string[],
      options: { translateTo: string | null; lyricsText?: string; force?: boolean },
    ) => {
      if (!backend.baseUrl) throw new Error("Backend is not ready yet");
      const base = backend.baseUrl;

      for (let i = 0; i < urls.length; i += 1) {
        ensureUrlMeta(urls[i]);
        const payload: JobCreateRequest = {
          url: urls[i],
          translate_to: options.translateTo || null,
          lyrics_text: i === 0 && options.lyricsText?.trim() ? options.lyricsText : null,
          fetch_lyrics: true,
          force: Boolean(options.force),
        };
        const created = await createJob(base, payload);
        setJobs((prev) => [created, ...prev.filter((j) => j.url !== created.url)]);
        attachJobStream(created.id, base, i === 0);
      }

      setRightView("library");
    },
    [attachJobStream, backend.baseUrl, ensureUrlMeta],
  );

  const triggerExport = useCallback(
    async (songId: string, formats: string[], translationLang?: string | null) => {
      if (!backend.baseUrl) return [];
      const res = await exportSong(backend.baseUrl, songId, formats, translationLang);
      return res.exports;
    },
    [backend.baseUrl],
  );

  const deleteSong = useCallback(
    async (songId: string) => {
      await deleteSongLocal(songId);
      songCacheRef.current.delete(songId);

      const remaining = songs.filter((s) => s.id !== songId);
      setSongs(remaining);

      if (activeSongIdRef.current === songId) {
        engineRef.current?.pause();
        setActiveSongId(null);
        setActiveSong(null);
        setIsPlaying(false);
        setPalette(DEFAULT_PALETTE);
        if (remaining.length > 0) {
          void playSongById(remaining[0].id, false);
        }
      }
    },
    [songs, playSongById],
  );

  // macOS Control Center / AirPods / Media Keys integration
  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    if (activeSong) {
      const thumbUrl = activeSong.files.thumbnail
        ? songFileUrl(backend.baseUrl, activeSong.id, activeSong.files.thumbnail) || null
        : null;
      ms.metadata = new MediaMetadata({
        title: activeSong.title,
        artist: activeSong.artist || "Unknown Artist",
        album: activeSong.album || "",
        artwork: thumbUrl ? [{ src: thumbUrl }] : [],
      });
    } else {
      ms.metadata = null;
    }
    ms.playbackState = isPlaying ? "playing" : "paused";
  }, [activeSong, backend.baseUrl, isPlaying]);

  useEffect(() => {
    if (typeof navigator === "undefined" || !("mediaSession" in navigator)) {
      return;
    }
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", () => void engineRef.current?.play());
    ms.setActionHandler("pause", () => engineRef.current?.pause());
    ms.setActionHandler("previoustrack", () => prevTrack());
    ms.setActionHandler("nexttrack", () => nextTrack());
    ms.setActionHandler("seekto", (details) => {
      if (typeof details.seekTime === "number") {
        engineRef.current?.seek(details.seekTime);
      }
    });
    return () => {
      ms.setActionHandler("play", null);
      ms.setActionHandler("pause", null);
      ms.setActionHandler("previoustrack", null);
      ms.setActionHandler("nexttrack", null);
      ms.setActionHandler("seekto", null);
    };
  }, [prevTrack, nextTrack]);

  const restartBackend = useCallback(async () => {
    setBackend((prev) => ({ ...prev, status: "starting", error: null }));
    const info = await restartTauriBackend();
    if (info) setBackend(info);
  }, []);

  const subscribeTime = useCallback((listener: (snap: AudioClockSnapshot) => void) => {
    if (!engineRef.current) return () => {};
    return engineRef.current.subscribeTime(listener);
  }, []);

  const getTimeSnapshot = useCallback(() => {
    return engineRef.current?.getSnapshot() ?? { currentTime: 0, duration: 0 };
  }, []);

  const value = useMemo<PlayerContextValue>(
    () => ({
      backend,
      health,
      libraryLoaded,
      songs,
      activeSong,
      activeSongId,
      palette,
      jobs,
      urlMetaMap,
      ensureUrlMeta,
      isPlaying,
      isLoadingAudio,
      hasStems,
      audioError,
      volume,
      muted,
      vocalLevel,
      shuffle,
      repeat,
      favorites,
      lyricsPrefs,
      defaultTranslateLang,
      rightView,
      compactMode,
      addModalOpen,
      addModalInitialUrls,
      settingsOpen,
      setRightView,
      setCompactMode,
      openAddModal,
      closeAddModal,
      setSettingsOpen,
      playSongById,
      togglePlay,
      seek,
      nextTrack,
      prevTrack,
      setVolume,
      toggleMute,
      setVocalLevel,
      toggleShuffle,
      cycleRepeat,
      toggleFavorite,
      updateLyricsPrefs,
      setDefaultTranslateLang,
      submitUrls,
      triggerExport,
      deleteSong,
      refreshLibrary,
      restartBackend,
      subscribeTime,
      getTimeSnapshot,
    }),
    [
      backend,
      health,
      libraryLoaded,
      songs,
      activeSong,
      activeSongId,
      palette,
      jobs,
      urlMetaMap,
      ensureUrlMeta,
      isPlaying,
      isLoadingAudio,
      hasStems,
      audioError,
      volume,
      muted,
      vocalLevel,
      shuffle,
      repeat,
      favorites,
      lyricsPrefs,
      defaultTranslateLang,
      rightView,
      compactMode,
      addModalOpen,
      addModalInitialUrls,
      settingsOpen,
      openAddModal,
      closeAddModal,
      playSongById,
      togglePlay,
      seek,
      nextTrack,
      prevTrack,
      setVolume,
      toggleMute,
      setVocalLevel,
      toggleShuffle,
      cycleRepeat,
      toggleFavorite,
      updateLyricsPrefs,
      setDefaultTranslateLang,
      submitUrls,
      triggerExport,
      deleteSong,
      refreshLibrary,
      restartBackend,
      subscribeTime,
      getTimeSnapshot,
    ],
  );

  return <PlayerContext.Provider value={value}>{children}</PlayerContext.Provider>;
}

export function usePlayer(): PlayerContextValue {
  const ctx = useContext(PlayerContext);
  if (!ctx) throw new Error("usePlayer must be used within PlayerProvider");
  return ctx;
}

/**
 * Subscribes to the audio clock and ONLY triggers a React re-render
 * when the active lyric line index actually changes.
 */
export function useActiveLineIndex(lines: LyricLine[]): number {
  const { subscribeTime, getTimeSnapshot } = usePlayer();
  const activeIdxRef = useRef(-1);

  return useSyncExternalStore(
    (onStoreChange) =>
      subscribeTime(({ currentTime }) => {
        const nextIdx = findActiveLineIndex(lines, currentTime);
        if (nextIdx !== activeIdxRef.current) {
          activeIdxRef.current = nextIdx;
          onStoreChange();
        }
      }),
    () => {
      const idx = findActiveLineIndex(lines, getTimeSnapshot().currentTime);
      activeIdxRef.current = idx;
      return idx;
    },
    () => -1,
  );
}

export function findActiveLineIndex(lines: LyricLine[], time: number): number {
  if (lines.length === 0) return -1;
  // Slight anticipation offset (80ms) feels snappier for lyrics
  const t = time + 0.08;
  if (t < lines[0].start) return -1;
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (t >= line.start && t <= line.end) {
      return i;
    }
    if (t < line.start) {
      return i - 1;
    }
  }
  return lines.length - 1;
}
