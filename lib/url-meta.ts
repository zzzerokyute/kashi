export interface UrlMetadata {
  url: string;
  title: string;
  artist: string | null;
  thumbnailUrl: string | null;
  provider: string | null;
}

const metaCache = new Map<string, UrlMetadata>();
const inflightRequests = new Map<string, Promise<UrlMetadata | null>>();

const DECORATION_RE =
  /\s*[\(\[]\s*(?:official|lyric|lyrics|lirik|mv|music video|audio|hd|4k)[^\)\]]*[\)\]]/gi;

function cleanTitle(raw: string): string {
  const trimmed = raw.replace(DECORATION_RE, "").trim();
  return trimmed || raw.trim();
}

function extractYouTubeId(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.hostname.includes("youtu.be")) {
      return parsed.pathname.split("/").filter(Boolean)[0] || null;
    }
    if (parsed.hostname.includes("youtube.com")) {
      return parsed.searchParams.get("v") || null;
    }
  } catch {
    // ignore invalid URLs
  }
  return null;
}

export function getCachedUrlMetadata(url: string): UrlMetadata | null {
  return metaCache.get(url) ?? null;
}

export async function prefetchUrlMetadata(url: string): Promise<UrlMetadata | null> {
  const existing = metaCache.get(url);
  if (existing) return existing;

  const inflight = inflightRequests.get(url);
  if (inflight) return inflight;

  const promise = (async (): Promise<UrlMetadata | null> => {
    try {
      const res = await fetch(
        `https://noembed.com/embed?url=${encodeURIComponent(url)}`,
        { signal: AbortSignal.timeout(4000) },
      );
      if (!res.ok) return null;
      const data = (await res.json()) as {
        title?: string;
        author_name?: string;
        thumbnail_url?: string;
        provider_name?: string;
        error?: string;
      };
      if (data.error || !data.title) return null;

      const ytId = extractYouTubeId(url);
      const fallbackThumb = ytId
        ? `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
        : null;

      const meta: UrlMetadata = {
        url,
        title: cleanTitle(data.title),
        artist: data.author_name?.trim() || null,
        thumbnailUrl: data.thumbnail_url || fallbackThumb,
        provider: data.provider_name || null,
      };
      metaCache.set(url, meta);
      return meta;
    } catch {
      return null;
    } finally {
      inflightRequests.delete(url);
    }
  })();

  inflightRequests.set(url, promise);
  return promise;
}
