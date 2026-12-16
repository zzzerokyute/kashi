export interface AmbientPalette {
  primary: string;
  secondary: string;
  tertiary: string;
  base: string;
}

export const DEFAULT_PALETTE: AmbientPalette = {
  primary: "rgb(104, 86, 78)",
  secondary: "rgb(78, 72, 74)",
  tertiary: "rgb(120, 96, 84)",
  base: "rgb(48, 44, 43)",
};

const paletteCache = new Map<string, AmbientPalette>();

interface RgbSample {
  r: number;
  g: number;
  b: number;
  saturation: number;
  luminance: number;
  weight: number;
}

function rgbToHslStats(r: number, g: number, b: number): { s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  if (max === min) return { s: 0, l };
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  return { s, l };
}

/**
 * Clamp luminance into a rich Apple Music-like dark ambient range
 * so white lyrics and frosted glass always stay crisp and legible.
 */
function toneForAmbient(r: number, g: number, b: number, targetMaxLum: number, targetMinLum: number): string {
  const lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
  let scale = 1;
  if (lum > targetMaxLum && lum > 0.001) {
    scale = targetMaxLum / lum;
  } else if (lum < targetMinLum && lum > 0.001) {
    scale = Math.min(1.65, targetMinLum / lum);
  }
  const cr = Math.min(220, Math.max(20, Math.round(r * scale)));
  const cg = Math.min(220, Math.max(20, Math.round(g * scale)));
  const cb = Math.min(220, Math.max(20, Math.round(b * scale)));
  return `rgb(${cr}, ${cg}, ${cb})`;
}

export async function extractPaletteFromImage(
  imageUrl: string,
  cacheKey?: string,
): Promise<AmbientPalette> {
  if (cacheKey && paletteCache.has(cacheKey)) {
    return paletteCache.get(cacheKey)!;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Failed to load artwork for color extraction"));
      el.src = imageUrl;
    });

    const size = 28;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return DEFAULT_PALETTE;

    ctx.drawImage(img, 0, 0, size, size);
    const { data } = ctx.getImageData(0, 0, size, size);

    const buckets = new Map<string, RgbSample>();

    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3];
      if (a < 128) continue;

      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const { s, l } = rgbToHslStats(r, g, b);

      // Quantize into 16-step buckets to group similar colors quickly
      const qr = r >> 4;
      const qg = g >> 4;
      const qb = b >> 4;
      const key = `${qr},${qg},${qb}`;

      const existing = buckets.get(key);
      // Prefer mid-tone saturated colors over pure black/white
      const chromaBoost = 0.4 + s * 1.8;
      const midBoost = 1 - Math.abs(l - 0.45);
      const weight = chromaBoost * Math.max(0.25, midBoost);

      if (existing) {
        existing.r = (existing.r * existing.weight + r * weight) / (existing.weight + weight);
        existing.g = (existing.g * existing.weight + g * weight) / (existing.weight + weight);
        existing.b = (existing.b * existing.weight + b * weight) / (existing.weight + weight);
        existing.weight += weight;
      } else {
        buckets.set(key, {
          r,
          g,
          b,
          saturation: s,
          luminance: l,
          weight,
        });
      }
    }

    const sorted = Array.from(buckets.values()).sort((a, b) => b.weight - a.weight);
    if (sorted.length === 0) return DEFAULT_PALETTE;

    const pickDistinct = (candidates: RgbSample[], picked: RgbSample[]): RgbSample => {
      for (const candidate of candidates) {
        const farEnough = picked.every((p) => {
          const dr = candidate.r - p.r;
          const dg = candidate.g - p.g;
          const db = candidate.b - p.b;
          return dr * dr + dg * dg + db * db > 1800;
        });
        if (farEnough) return candidate;
      }
      return candidates[Math.min(picked.length, candidates.length - 1)];
    };

    const c1 = sorted[0];
    const c2 = pickDistinct(sorted, [c1]);
    const c3 = pickDistinct(sorted, [c1, c2]);

    const palette: AmbientPalette = {
      primary: toneForAmbient(c1.r, c1.g, c1.b, 0.46, 0.2),
      secondary: toneForAmbient(c2.r, c2.g, c2.b, 0.4, 0.17),
      tertiary: toneForAmbient(c3.r, c3.g, c3.b, 0.42, 0.18),
      base: toneForAmbient(c1.r * 0.72, c1.g * 0.72, c1.b * 0.72, 0.24, 0.12),
    };

    if (cacheKey) {
      paletteCache.set(cacheKey, palette);
    }
    return palette;
  } catch {
    return DEFAULT_PALETTE;
  }
}
