export interface TimedWord {
  word: string;
  start: number;
  end: number;
  romanized: string | null;
  ipa: string | null;
}

export interface LyricLine {
  section: string | null;
  text: string;
  romanized: string | null;
  start: number;
  end: number;
  translation: Record<string, string>;
  words: TimedWord[];
}

export interface SongFiles {
  playback: string;
  transcription: string;
  instrumental: string | null;
  thumbnail: string | null;
  vocals: string | null;
}

export interface Song {
  schema_version: number;
  id: string;
  source_url: string;
  title: string;
  artist: string | null;
  album: string | null;
  year: number | null;
  genre: string | null;
  duration: number | null;
  language: string | null;
  language_probability: number | null;
  lyrics_source: string | null;
  alignment_source: string | null;
  files: SongFiles;
  lines: LyricLine[];
}

export interface SongSummary {
  id: string;
  title: string;
  artist: string | null;
  album: string | null;
  duration: number | null;
  language: string | null;
  files: SongFiles;
}

export interface JobRecord {
  id: string;
  url: string;
  status: "queued" | "running" | "completed" | "failed" | string;
  created_at: number;
  started_at: number | null;
  finished_at: number | null;
  stage: string | null;
  song_id: string | null;
  cached: boolean;
  exports: string[];
  error: string | null;
}

export interface JobCreateRequest {
  url: string;
  translate_to?: string | null;
  lyrics_text?: string | null;
  fetch_lyrics?: boolean;
  export_formats?: string[];
  force?: boolean;
}

export interface PipelineEvent {
  stage?: string;
  status: string;
  message?: string;
  song_id?: string;
  data?: Record<string, unknown>;
  event?: string;
  error?: string | null;
}

export interface EnvironmentDiagnostics {
  ffmpeg: string | null;
  ffmpeg_available: boolean;
  ffmpeg_error: string | null;
  crispasr: string | null;
  crispasr_available: boolean;
  crispasr_error: string | null;
  torch_device: string;
  ct2_device: string;
  ct2_compute_type: string;
  cuda_available: boolean;
  mps_available: boolean;
}

export interface HealthResponse {
  status: string;
  data_dir: string;
  environment: EnvironmentDiagnostics;
}

export interface BackendInfo {
  baseUrl: string;
  status: "starting" | "ready" | "error" | "stopped" | string;
  error: string | null;
  dataDir: string;
  launchMode: string;
}

export interface StorageInfo {
  songsDir: string;
  modelsDir: string;
  songsBytes: number;
  modelsBytes: number;
  songCount: number;
}

export type PrimaryLyricMode = "native" | "romanized";
export type RepeatMode = "off" | "all" | "one";
export type RightPanelView = "lyrics" | "library";

export interface LyricsDisplayPrefs {
  primary: PrimaryLyricMode;
  showSecondaryPair: boolean;
  showTranslation: boolean;
  translationLang: string;
  showIpa: boolean;
}
