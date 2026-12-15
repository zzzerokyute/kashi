import type {
  BackendInfo,
  HealthResponse,
  JobCreateRequest,
  JobRecord,
  PipelineEvent,
  Song,
  SongSummary,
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
