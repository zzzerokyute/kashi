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
  const {
    activeSong,
    lyricsPrefs,
    seek,
    isPlaying,
    togglePlay,
    getTimeSnapshot,
    subscribeTime,
  } = usePlayer();

  const lines = useMemo(() => activeSong?.lines ?? [], [activeSong?.lines]);
  const activeIdx = useActiveLineIndex(lines);

  const containerRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const [userScrollingSongId, setUserScrollingSongId] = useState<string | null>(null);
  const userScrolling = Boolean(activeSong?.id && userScrollingSongId === activeSong.id);
  const scrollTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const programmaticScrollRef = useRef(false);
  const lastTimeRef = useRef(0);

  // Smoothly scroll to top (used when restarting a song before the first line)
  const scrollToTop = () => {
    const container = containerRef.current;
    if (!container) return;

    programmaticScrollRef.current = true;
    container.scrollTo({
      top: 0,
      behavior: "smooth",
    });

    const resetTimer = setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 550);
    return resetTimer;
  };

  // Detect instrumental intro or long inter-line break (>4s) without redundant setState calls
  const [inInstrumentalBreak, setInInstrumentalBreak] = useState(false);
  const breakStateRef = useRef(false);
  useEffect(() => {
    const checkBreak = (t: number) => {
      let nextBreak = false;
      if (lines.length > 0) {
        if (activeIdx === -1) {
          const nextFirst = lines[0]?.start ?? 0;
          nextBreak = nextFirst - t > 3.5;
        } else {
          const cur = lines[activeIdx];
          const next = lines[activeIdx + 1];
          nextBreak = Boolean(cur && next && t > cur.end + 0.6 && next.start - t > 3.2);
        }
      }
      if (nextBreak !== breakStateRef.current) {
        breakStateRef.current = nextBreak;
        setInInstrumentalBreak(nextBreak);
      }
    };

    const initialTime = getTimeSnapshot().currentTime;
    lastTimeRef.current = initialTime;
    checkBreak(initialTime);
    return subscribeTime(({ currentTime }) => {
      const jumpedBack = lastTimeRef.current - currentTime > 1.5;
      lastTimeRef.current = currentTime;
      if (jumpedBack) {
        if (scrollTimerRef.current) {
          clearTimeout(scrollTimerRef.current);
          scrollTimerRef.current = null;
        }
        setUserScrollingSongId(null);
        if (lines.length > 0 && currentTime < lines[0].start) {
          scrollToTop();
        }
      }
      checkBreak(currentTime);
    });
  }, [lines, activeIdx, getTimeSnapshot, subscribeTime]);

  useEffect(() => {
    if (scrollTimerRef.current) {
      clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = null;
    }
    containerRef.current?.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
  }, [activeSong?.id]);

  // Smoothly scroll active line into the upper-middle focal zone (~28% from top)
  const scrollToLine = (idx: number) => {
    const container = containerRef.current;
    const target = lineRefs.current[idx];
    if (!container || !target) return;

    const containerRect = container.getBoundingClientRect();
    const targetRect = target.getBoundingClientRect();
    const targetTop =
      targetRect.top - containerRect.top + container.scrollTop - container.clientHeight * 0.28;

    programmaticScrollRef.current = true;
    container.scrollTo({
      top: Math.max(0, targetTop),
      behavior: "smooth",
    });

    const resetTimer = setTimeout(() => {
      programmaticScrollRef.current = false;
    }, 550);
    return resetTimer;
  };

  useEffect(() => {
    if (userScrolling) return;
    const resetTimer = activeIdx < 0 ? scrollToTop() : scrollToLine(activeIdx);
    return () => {
      if (resetTimer) clearTimeout(resetTimer);
    };
  }, [activeIdx, activeSong?.id, userScrolling, lyricsPrefs.primary, lyricsPrefs.showSecondaryPair, lyricsPrefs.showTranslation, lyricsPrefs.showIpa]);

  const handleUserScroll = () => {
    if (programmaticScrollRef.current) return;
    setUserScrollingSongId(activeSong?.id ?? null);
    if (scrollTimerRef.current) clearTimeout(scrollTimerRef.current);
    scrollTimerRef.current = setTimeout(() => {
      setUserScrollingSongId(null);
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
        className="no-scrollbar h-full w-full overflow-y-auto px-8 pb-[42vh] pt-[24vh] md:px-12"
        style={{
          maskImage:
            "linear-gradient(to bottom, transparent 0%, black 14%, black 84%, transparent 100%)",
          WebkitMaskImage:
            "linear-gradient(to bottom, transparent 0%, black 14%, black 84%, transparent 100%)",
        }}
      >
        <div className="mx-auto flex max-w-[640px] flex-col gap-9">
          <AnimatePresence>
            {inInstrumentalBreak && activeIdx === -1 && isPlaying && (
              <InstrumentalDots key="intro-dots" />
            )}
          </AnimatePresence>

          {lines.map((line, index) => {
            const isActive = index === activeIdx;
            const distance = activeIdx === -1 ? Math.min(index, 3) : Math.abs(index - activeIdx);

            // Depth-of-field blur & opacity matching Apple Music (text-shadow avoids WebKit filter:blur() Metal edge artifact)
            const blurPx =
              userScrolling || isActive || distance > 5
                ? 0
                : distance === 1
                  ? 3
                  : distance === 2
                    ? 5
                    : 7;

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
                <button
                  ref={(el) => {
                    lineRefs.current[index] = el;
                  }}
                  type="button"
                  onClick={() => {
                    if (scrollTimerRef.current) {
                      clearTimeout(scrollTimerRef.current);
                      scrollTimerRef.current = null;
                    }
                    setUserScrollingSongId(null);
                    seek(line.start);
                    if (!isPlaying) {
                      void togglePlay();
                    }
                    scrollToLine(index);
                  }}
                  data-blurred={blurPx > 0 ? "true" : undefined}
                  style={
                    {
                      opacity,
                      transform: isActive ? "scale(1.02)" : "scale(0.985)",
                      transformOrigin: "left center",
                      "--lyric-blur": `${blurPx}px`,
                    } as React.CSSProperties
                  }
                  className="lyric-line-btn group block w-full cursor-pointer px-2 py-1 text-left transition-[transform,opacity] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] hover:!opacity-90 hover:scale-100 active:scale-[0.985] focus:outline-none"
                >
                  {/* Primary Lyric Line */}
                  <div
                    className={`lyric-line-text lyric-line-primary text-[30px] font-bold leading-[1.2] tracking-[-0.02em] transition-[color,text-shadow] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:text-[36px] ${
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
                        className={`lyric-line-text lyric-line-sub mt-1.5 overflow-hidden text-[15px] font-semibold leading-snug transition-[color,text-shadow] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:text-[16px] ${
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
                        className={`lyric-line-text lyric-line-sub mt-1.5 overflow-hidden text-[14px] font-medium leading-snug transition-[color,text-shadow] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] md:text-[15px] ${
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
                        className={`lyric-line-text lyric-line-sub mt-1 overflow-hidden font-mono text-[12px] leading-snug transition-[color,text-shadow] duration-[380ms] ease-[cubic-bezier(0.22,1,0.36,1)] ${
                          isActive ? "text-white/65" : "text-white/45"
                        }`}
                      >
                        /{ipaText}/
                      </motion.div>
                    )}
                  </AnimatePresence>
                </button>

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
