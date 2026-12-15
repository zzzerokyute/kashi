export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.floor(seconds);
  const mins = Math.floor(whole / 60);
  const secs = whole % 60;
  return `${mins}:${secs.toString().padStart(2, "0")}`;
}

export function formatRemainingTime(current: number, duration: number): string {
  if (!Number.isFinite(duration) || duration <= 0) return "-0:00";
  const remaining = Math.max(0, duration - Math.max(0, current));
  return `-${formatTime(remaining)}`;
}

const languageFormatter =
  typeof Intl !== "undefined" && typeof Intl.DisplayNames !== "undefined"
    ? new Intl.DisplayNames(["en"], { type: "language" })
    : null;

export function formatLanguageName(code: string | null | undefined): string {
  if (!code) return "";
  const cleaned = code.trim().toLowerCase();
  try {
    return languageFormatter?.of(cleaned) || cleaned.toUpperCase();
  } catch {
    return cleaned.toUpperCase();
  }
}

export function extractUrlsFromText(input: string): string[] {
  const lines = input
    .split(/[\s\r\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const unique: string[] = [];
  for (const part of lines) {
    if (/^https?:\/\/\S+$/i.test(part) && !unique.includes(part)) {
      unique.push(part);
    }
  }
  return unique;
}

export const STAGE_LABELS: Record<string, string> = {
  fetch_info: "Fetching media info",
  download: "Downloading audio",
  separate: "Separating vocals & instrumental",
  resample: "Preparing 16 kHz stem",
  thumbnail: "Fetching cover artwork",
  lyrics: "Acquiring lyrics",
  align: "Aligning word & line timings",
  translate: "Translating lines",
  save: "Saving song record",
  export: "Exporting subtitles",
  complete: "Ready to play",
};

export const STAGE_ORDER = [
  "fetch_info",
  "download",
  "separate",
  "resample",
  "thumbnail",
  "lyrics",
  "align",
  "translate",
  "save",
  "complete",
] as const;

export function stageProgressPercent(stage: string | null): number {
  if (!stage) return 5;
  const idx = STAGE_ORDER.indexOf(stage as (typeof STAGE_ORDER)[number]);
  if (idx === -1) return 15;
  return Math.round(((idx + 1) / STAGE_ORDER.length) * 100);
}
