"use client";

import { usePlayer } from "@/lib/player-store";

export function AmbientBackground() {
  const { palette } = usePlayer();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 overflow-hidden transition-colors duration-[1200ms] ease-out"
      style={{ backgroundColor: palette.base }}
    >
      {/* Pure multi-stop radial gradients (no live CSS blur filter) for 120fps GPU compositing */}
      <div
        className="animate-orb-a absolute -left-[22%] -top-[24%] h-[92vh] w-[92vw] rounded-full opacity-85 transition-[background] duration-[1200ms] ease-out will-change-transform"
        style={{
          background: `radial-gradient(circle at center, ${palette.primary} 0%, color-mix(in srgb, ${palette.primary} 48%, transparent) 38%, transparent 72%)`,
        }}
      />

      <div
        className="animate-orb-b absolute -right-[18%] top-[6%] h-[94vh] w-[86vw] rounded-full opacity-80 transition-[background] duration-[1200ms] ease-out will-change-transform"
        style={{
          background: `radial-gradient(circle at center, ${palette.secondary} 0%, color-mix(in srgb, ${palette.secondary} 45%, transparent) 38%, transparent 72%)`,
        }}
      />

      <div
        className="animate-orb-c absolute -bottom-[30%] left-[12%] h-[88vh] w-[88vw] rounded-full opacity-75 transition-[background] duration-[1200ms] ease-out will-change-transform"
        style={{
          background: `radial-gradient(circle at center, ${palette.tertiary} 0%, color-mix(in srgb, ${palette.tertiary} 42%, transparent) 38%, transparent 72%)`,
        }}
      />

      {/* Soft dark vignette to guarantee legible white typography */}
      <div
        className="absolute inset-0"
        style={{
          background:
            "radial-gradient(ellipse at 50% 45%, rgba(0,0,0,0.04) 0%, rgba(0,0,0,0.34) 100%)",
        }}
      />
    </div>
  );
}
