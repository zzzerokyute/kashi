"use client";

import { useEffect, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { usePlayer } from "@/lib/player-store";
import { songFileUrl } from "@/lib/utakit-client";

const blurredArtworkCache = new Map<string, string>();

async function buildBlurredArtworkDataUrl(imageUrl: string): Promise<string | null> {
  if (blurredArtworkCache.has(imageUrl)) {
    return blurredArtworkCache.get(imageUrl)!;
  }

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.crossOrigin = "anonymous";
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Failed to load artwork"));
      el.src = imageUrl;
    });

    const size = 96;
    const canvas = document.createElement("canvas");
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Overdraw by 24px on every side so blur kernel never pulls transparent/black borders
    ctx.filter = "blur(18px) saturate(155%) brightness(0.64)";
    ctx.drawImage(img, -24, -24, size + 48, size + 48);

    const dataUrl = canvas.toDataURL("image/jpeg", 0.88);
    blurredArtworkCache.set(imageUrl, dataUrl);
    return dataUrl;
  } catch {
    return null;
  }
}

export function AmbientBackground() {
  const { backend, activeSong } = usePlayer();
  const [bgState, setBgState] = useState<{ thumbUrl: string; dataUrl: string } | null>(
    null,
  );

  const thumbUrl =
    activeSong?.files.thumbnail && backend.baseUrl
      ? songFileUrl(backend.baseUrl, activeSong.id, activeSong.files.thumbnail)
      : null;

  useEffect(() => {
    if (!thumbUrl) return;
    let cancelled = false;

    void buildBlurredArtworkDataUrl(thumbUrl).then((dataUrl) => {
      if (!cancelled && dataUrl) {
        setBgState({ thumbUrl, dataUrl });
      }
    });

    return () => {
      cancelled = true;
    };
  }, [thumbUrl]);

  const bgImage = thumbUrl && bgState?.thumbUrl === thumbUrl ? bgState.dataUrl : null;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden"
      style={{
        background:
          "linear-gradient(145deg, #2b2726 0%, #1d1b1b 55%, #262221 100%)",
      }}
    >
      <AnimatePresence mode="sync">
        {bgImage && (
          <motion.img
            key={bgImage}
            src={bgImage}
            alt=""
            initial={{ opacity: 0, scale: 1.12 }}
            animate={{ opacity: 1, scale: 1.16 }}
            exit={{ opacity: 0 }}
            transition={{
              opacity: { duration: 1.1, ease: "easeOut" },
              scale: { duration: 18, repeat: Infinity, repeatType: "reverse", ease: "easeInOut" },
            }}
            className="absolute inset-0 h-full w-full object-cover will-change-transform"
          />
        )}
      </AnimatePresence>

      {/* Uniform soft readability wash so white lyrics & Liquid Glass stay crisp */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0.16) 0%, rgba(0,0,0,0.38) 100%)",
        }}
      />
    </div>
  );
}
