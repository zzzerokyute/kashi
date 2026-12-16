"use client";

import { AnimatePresence, motion } from "motion/react";
import { usePlayer } from "@/lib/player-store";

const NOISE_SVG_DATA_URI =
  "url(\"data:image/svg+xml,%3Csvg viewBox='0 0 200 200' xmlns='http://www.w3.org/2000/svg'%3E%3Cfilter id='n'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.85' numOctaves='3' stitchTiles='stitch'/%3E%3C/filter%3E%3Crect width='100%25' height='100%25' filter='url(%23n)'/%3E%3C/svg%3E\")";

export function AmbientBackground() {
  const { palette } = usePlayer();
  const paletteKey = `${palette.base}-${palette.primary}-${palette.secondary}-${palette.tertiary}`;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden"
      style={{ backgroundColor: palette.base }}
    >
      {/* Single oversized seamless multi-stop mesh gradient — zero seams, 120fps GPU drift */}
      <AnimatePresence mode="sync">
        <motion.div
          key={paletteKey}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 1.1, ease: "easeOut" }}
          className="animate-orb-a absolute -inset-[22%] will-change-transform"
          style={{
            backgroundImage: [
              `radial-gradient(62% 62% at 24% 26%, ${palette.primary} 0%, transparent 72%)`,
              `radial-gradient(58% 64% at 78% 28%, ${palette.secondary} 0%, transparent 74%)`,
              `radial-gradient(66% 58% at 48% 82%, ${palette.tertiary} 0%, transparent 74%)`,
              `linear-gradient(155deg, ${palette.base} 0%, ${palette.secondary} 52%, ${palette.base} 100%)`,
            ].join(", "),
          }}
        />
      </AnimatePresence>

      {/* Subtle static dithering grain eliminates 8-bit sRGB gradient banding */}
      <div
        className="absolute inset-0 opacity-[0.035] mix-blend-overlay"
        style={{ backgroundImage: NOISE_SVG_DATA_URI }}
      />

      {/* Soft readability vignette */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0.06) 0%, rgba(0,0,0,0.34) 100%)",
        }}
      />
    </div>
  );
}
