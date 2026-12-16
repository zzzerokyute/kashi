"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { useActiveLineIndex, usePlayer } from "@/lib/player-store";
import type { LyricLine } from "@/lib/types";

function getLineIpa(line: LyricLine): string | null {
  const parts = line.words
    .map((w) => w.ipa?.trim())
    .filter((v): v is string => Boolean(v));
  if (parts.length === 0) return null;
  return parts.join(" ");
}

function getLineTranslation(line: LyricLine, preferredLang: string): string | null {
  const map = line.translation || {};
  if (preferredLang && map[preferredLang]) {
    return map[preferredLang];
  }
  const firstKey = Object.keys(map)[0];
  return firstKey ? map[firstKey] : null;
}

function InstrumentalDots() {
  return (
    <motion.div
      initial={{ opacity: 0, scale: 0.9 }}
      animate={{ opacity: 1, scale: 1 }}
      exit={{ opacity: 0, scale: 0.9 }}
      transition={{ duration: 0.3 }}
      className="flex items-center gap-2 py-3 pl-1"
      aria-label="Instrumental break"
    >
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="h-2.5 w-2.5 rounded-full bg-white/85"
          animate={{
            opacity: [0.35, 1, 0.35],
            scale: [0.88, 1.12, 0.88],
          }}
          transition={{
            duration: 1.5,
            repeat: Infinity,
            delay: i * 0.24,
            ease: "easeInOut",
          }}
        />
      ))}
    </motion.div>
  );
}

export function LyricsView() {
  const { activeSong, lyricsPrefs, seek, isPlaying, getTimeSnapshot, subscribeTime } =
    usePlayer();

  const lines = useMemo(() => activeSong?.lines ?? [], [activeSong?.lines]);
  const activeIdx = useActiveLineIndex(lines);

  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [userScrolling, setUserScrolling] = useState(false);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const programmaticScrollRef = useRef(false);

  // Detect instrumental intro or long inter-line break (>4s)
  const [inInstrumentalBreak, setInInstrumentalBreak] = useState(false);
  useEffect(() => {
    const checkBreak = (t: number) => {
      if (lines.length === 0) {
        setInInstrumentalBreak(false);
        return;
      }
      if (activeIdx === -1) {
        const nextFirst = lines[0]?.start ?? 0;
        setInInstrumentalBreak(nextFirst - t > 3.5);
        return;
      }
      const cur = lines[activeIdx];
      const next = lines[activeIdx + 1];
      if (cur && next && t > cur.end + 0.6 && next.start - t > 3.2) {
        setInInstrumentalBreak(true);
      } else {
        setInInstrumentalBreak(false);
      }
    };

    checkBreak(getTimeSnapshot().currentTime);
    return subscribeTime(({ currentTime }) => checkBreak(currentTime));
  }, [lines, activeIdx, getTimeSnapshot, subscribeTime]);

  // Smoothly scroll active line into the upper-middle focal zone (~32% from top)
  useEffect(() => {
    if (userScrolling || activeIdx < 0) return;
    const container = containerRef.current;
    const target = lineRefs.current[activeIdx];
    if (!container || !target) return;

    const targetTop = target.offsetTop - container.clientHeight * 0.3;
    programmaticScrollRef.current = true;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: "smooth",
    });

    const resetTimer = setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 550);
    return () => clearTimeout(resetTimer);
  }, [activeIdx, userScrolling, lyricsPrefs.primary, lyricsPrefs.showSecondaryPair, lyricsPrefs.showTranslation, lyricsPrefs.showIpa]);

  const handleUserScroll = () => {
    if (programmaticScrollRef.current) return;
    setUserScrolling(true);
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      setUserScrolling(false);
    }, 2800);
  };

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    };
  }, []);

  if (!activeSong) {
    return null;
  }

  if (lines.length === 0) {
    return (
      <div className="flex h-full items-center justify-center px-10 text-center">
        <p className="text-lg font-medium text-white/50">
          No synced lyrics available for this track.
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Top & bottom soft fade masks */}
      <div
        ref={containerRef}
        onScroll={handleUserScroll}
        className="no-scrollbar h-full w-full overflow-y-auto px-6 pb-[42vh] pt-[24vh] md:px-10"
        style={{
          maskImage:
            "linear-gradient(to bottom, transparent 0%, black 14%, black 84%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent 0%, black 14%, black 84%, transparent 100%)",
        }}
      >
        <div className="mx-auto flex max-w-[600px] flex-col gap-7">
          <AnimatePresence>
            {inInstrumentalBreak && activeIdx === -1 && isPlaying && (
              <InstrumentalDots key="intro-dots" />
            )}
          </AnimatePresence>

          {lines.map((line, index) => {
            const isActive = index === activeIdx;
            const distance = activeIdx === -1 ? Math.min(index, 3) : Math.abs(index - activeIdx);

            // Depth-of-field blur & opacity matching Apple Music
            const blurPx =
              userScrolling || isActive
                ? 0
                : distance === 1
                  ? 1.15
                  : distance === 2
                    ? 2.5
                    : 4.2;

            const opacity = userScrolling
              ? isActive
                ? 1
                : 0.72
              : isActive
                ? 1
                : distance === 1
                  ? 0.44
                  : distance === 2
                    ? 0.27
                    : 0.15;

            const primaryIsRomaji =
              lyricsPrefs.primary === "romanized" && Boolean(line.romanized);

            const primaryText = primaryIsRomaji ? line.romanized! : line.text;
            const secondaryText = lyricsPrefs.showSecondaryPair
              ? primaryIsRomaji
                ? line.text
                : line.romanized
              : null;

            const translationText = lyricsPrefs.showTranslation
              ? getLineTranslation(line, lyricsPrefs.translationLang)
              : null;

            const ipaText = lyricsPrefs.showIpa ? getLineIpa(line) : null;

            return (
              <div key={`${activeSong.id}-${index}`}>
                <motion.button
                  ref={(el) => {
                    lineRefs.current[index] = el;
                  }}
                  type="button"
                  onClick={() => {
                    setUserScrolling(false);
                    seek(line.start);
                  }}
                  animate={{
                    opacity,
                    scale: isActive ? 1.02 : 0.985,
                    filter: `blur(${blurPx}px)`,
                  }}
                  whileHover={{
                    opacity: isActive ? 1 : 0.88,
                    filter: "blur(0px)",
                    scale: isActive ? 1.02 : 1,
                  }}
                  transition={{
                    type: "spring",
                    stiffness: 260,
                    damping: 28,
                    mass: 0.8,
                  }}
                  style={{ transformOrigin: "left center" }}
                  className="group block w-full cursor-pointer rounded-2xl px-2 py-1 text-left transition-colors focus:outline-none"
                >
                  {/* Primary Lyric Line */}
                  <div
                    className={`text-[26px] font-bold leading-[1.24] tracking-[-0.015em] md:text-[31px] ${
                      isActive ? "text-white" : "text-white/95"
                    }`}
                  >
                    {primaryText}
                  </div>

                  {/* Secondary Native / Romaji Pair */}
                  <AnimatePresence initial={false}>
                    {secondaryText && secondaryText !== primaryText && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.22 }}
                        className={`mt-1.5 overflow-hidden text-[14px] font-semibold leading-snug md:text-[15px] ${
                          isActive ? "text-white/85" : "text-white/70"
                        }`}
                      >
                        {secondaryText}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* Translation Reveal */}
                  <AnimatePresence initial={false}>
                    {translationText && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.24 }}
                        className={`mt-1.5 overflow-hidden text-[14px] font-medium leading-snug md:text-[15px] ${
                          isActive ? "text-white/75" : "text-white/55"
                        }`}
                      >
                        {translationText}
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* IPA Pronunciation Reveal */}
                  <AnimatePresence initial={false}>
                    {ipaText && (
                      <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: "auto" }}
                        exit={{ opacity: 0, height: 0 }}
                        transition={{ duration: 0.22 }}
                        className={`mt-1 overflow-hidden font-mono text-[12px] leading-snug ${
                          isActive ? "text-white/65" : "text-white/45"
                        }`}
                      >
                        /{ipaText}/
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.button>

                <AnimatePresence>
                  {inInstrumentalBreak && isActive && isPlaying && (
                    <div className="mt-3 pl-2">
                      <InstrumentalDots key={`break-${index}`} />
                    </div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}
