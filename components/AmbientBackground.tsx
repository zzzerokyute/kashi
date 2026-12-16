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
      {/* Top-left warm/primary artwork orb */}
      <div
        className="animate-orb-a absolute -left-[18%] -top-[20%] h-[78vh] w-[78vw] rounded-full opacity-80 blur-[110px] transition-colors duration-[1200ms] ease-out will-change-transform"
        style={{
          background: `radial-gradient(circle at center, ${palette.primary} 0%, transparent 72%)`,
        }}
      />

      {/* Right-center secondary orb */}
      <div
        className="animate-orb-b absolute -right-[14%] top-[12%] h-[82vh] w-[72vw] rounded-full opacity-75 blur-[120px] transition-colors duration-[1200ms] ease-out will-change-transform"
        style={{
          background: `radial-gradient(circle at center, ${palette.secondary} 0%, transparent 70%)`,
        }}
      />

      {/* Bottom-left/center tertiary accent orb */}
      <div
        className="animate-orb-c absolute -bottom-[26%] left-[18%] h-[74vh] w-[74vw] rounded-full opacity-70 blur-[125px] transition-colors duration-[1200ms] ease-out will-change-transform"
        style={{
          background: `radial-gradient(circle at center, ${palette.tertiary} 0%, transparent 72%)`,
        }}
      />

      {/* Soft dark vignette to guarantee legible white typography */}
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
