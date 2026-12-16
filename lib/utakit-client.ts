import type {
  BackendInfo,
  HealthResponse,
  JobCreateRequest,
  JobRecord,
  PipelineEvent,
  Song,
  SongSummary,
  StorageInfo,
} from "./types";

const DEFAULT_BROWSER_BACKEND =
  process.env.NEXT_PUBLIC_UTAKIT_URL || "http://127.0.0.1:8000";

export function isTauriEnvironment(): boolean {
  return (
    typeof window !== "undefined" &&
    "__TAURI_INTERNALS__" in window &&
    Boolean((window as unknown as { __TAURI_INTERNALS__?: unknown }).__TAURI_INTERNALS__)
  );
}

export function isWindowsPlatform(): boolean {
  if (typeof navigator === "undefined") return false;
  return /win/i.test(navigator.platform || navigator.userAgent);
}

export function isMacPlatform(): boolean {
  if (typeof navigator === "undefined") return true;
  return /mac/i.test(navigator.platform || navigator.userAgent);
}

export async function resolveBackendInfo(): Promise<BackendInfo> {
  if (isTauriEnvironment()) {
    const { invoke } = await import("@tauri-apps/api/core");
    return invoke<BackendInfo>("get_backend_info");
  }

  return {
    baseUrl: DEFAULT_BROWSER_BACKEND,
    status: "ready",
    error: null,
    dataDir: ".data",
    launchMode: "external",
  };
}

export async function restartTauriBackend(): Promise<BackendInfo | null> {
  if (!isTauriEnvironment()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<BackendInfo>("restart_backend");
}

export async function deleteSongLocal(songId: string): Promise<void> {
  if (!isTauriEnvironment()) {
    throw new Error("Deleting songs is only available in the desktop app");
  }
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("delete_song", { songId });
}

export async function getStorageInfo(): Promise<StorageInfo | null> {
  if (!isTauriEnvironment()) return null;
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<StorageInfo>("get_storage_info");
}

export async function openSongsFolder(): Promise<void> {
  if (!isTauriEnvironment()) return;
  const { invoke } = await import("@tauri-apps/api/core");
  await invoke("open_data_dir");
}

export async function listLocalSongs(): Promise<SongSummary[]> {
  if (!isTauriEnvironment()) return [];
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<SongSummary[]>("list_local_songs");
}

export async function getLocalSong(songId: string): Promise<Song> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<Song>("get_local_song", { songId });
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) {
    let detail = `${response.status} ${response.statusText}`;
    try {
      const body = (await response.json()) as { detail?: string };
      if (body?.detail) detail = body.detail;
    } catch {
      // ignore non-json error bodies
    }
    throw new Error(detail);
  }
  return response.json() as Promise<T>;
}

export function getHealth(baseUrl: string): Promise<HealthResponse> {
  return requestJson<HealthResponse>(`${baseUrl}/health`);
}

export function listSongs(baseUrl: string): Promise<SongSummary[]> {
  return requestJson<SongSummary[]>(`${baseUrl}/songs`);
}

export function getSong(baseUrl: string, songId: string): Promise<Song> {
  return requestJson<Song>(`${baseUrl}/songs/${encodeURIComponent(songId)}`);
}

export function songFileUrl(baseUrl: string, songId: string, filename: string): string {
  if (isTauriEnvironment()) {
    const schemeBase = isWindowsPlatform()
      ? "http://kashi-media.localhost"
      : "kashi-media://localhost";
    return `${schemeBase}/${encodeURIComponent(songId)}/${encodeURIComponent(filename)}`;
  }
  if (!baseUrl) return "";
  return `${baseUrl}/songs/${encodeURIComponent(songId)}/files/${encodeURIComponent(filename)}`;
}

export function createJob(baseUrl: string, payload: JobCreateRequest): Promise<JobRecord> {
  return requestJson<JobRecord>(`${baseUrl}/jobs`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
}

export function listJobs(baseUrl: string): Promise<JobRecord[]> {
  return requestJson<JobRecord[]>(`${baseUrl}/jobs`);
}

export function getJob(baseUrl: string, jobId: string): Promise<JobRecord> {
  return requestJson<JobRecord>(`${baseUrl}/jobs/${encodeURIComponent(jobId)}`);
}

export function exportSong(
  baseUrl: string,
  songId: string,
  formats: string[],
  translationLang?: string | null,
): Promise<{ song_id: string; exports: string[] }> {
  return requestJson<{ song_id: string; exports: string[] }>(
    `${baseUrl}/songs/${encodeURIComponent(songId)}/export`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        formats,
        translation_lang: translationLang || null,
      }),
    },
  );
}

export function subscribeJobEvents(
  baseUrl: string,
  jobId: string,
  handlers: {
    onEvent: (event: PipelineEvent) => void;
    onTerminal: (event: PipelineEvent) => void;
    onError?: (err: Event) => void;
  },
): () => void {
  const source = new EventSource(
    `${baseUrl}/jobs/${encodeURIComponent(jobId)}/events`,
  );

  source.onmessage = (msg) => {
    try {
      const parsed = JSON.parse(msg.data) as PipelineEvent;
      if (parsed.event === "terminal") {
        handlers.onTerminal(parsed);
        source.close();
      } else {
        handlers.onEvent(parsed);
      }
    } catch {
      // ignore malformed SSE frame
    }
  };

  source.onerror = (err) => {
    handlers.onError?.(err);
    if (source.readyState === EventSource.CLOSED) {
      source.close();
    }
  };

  return () => {
    source.close();
  };
}
