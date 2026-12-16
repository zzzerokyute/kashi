"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Languages, ListMusic, MessageSquareQuote, Mic } from "lucide-react";
import { formatLanguageName } from "@/lib/format";
import { usePlayer } from "@/lib/player-store";

export function BottomControls() {
  const {
    activeSong,
    hasStems,
    vocalLevel,
    setVocalLevel,
    lyricsPrefs,
    updateLyricsPrefs,
    rightView,
    setRightView,
    jobs,
  } = usePlayer();

  const [displayOpen, setDisplayOpen] = useState(false);
  const [singOpen, setSingOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const activeJobsCount = useMemo(
    () => jobs.filter((j) => j.status === "queued" || j.status === "running").length,
    [jobs],
  );

  const availableTranslations = useMemo(() => {
    const langs = new Set<string>();
    if (!activeSong) return [];
    for (const line of activeSong.lines) {
      for (const lang of Object.keys(line.translation || {})) {
        langs.add(lang);
      }
    }
    return Array.from(langs);
  }, [activeSong]);

  const hasRomaji = useMemo(
    () => Boolean(activeSong?.lines.some((l) => Boolean(l.romanized))),
    [activeSong],
  );

  const hasIpa = useMemo(
    () => Boolean(activeSong?.lines.some((l) => l.words.some((w) => Boolean(w.ipa)))),
    [activeSong],
  );

  useEffect(() => {
    if (!displayOpen && !singOpen) return;
    const handleDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setDisplayOpen(false);
        setSingOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setDisplayOpen(false);
        setSingOpen(false);
      }
    };
    window.addEventListener("mousedown", handleDown);
    window.addEventListener("keydown", handleEsc);
    return () => {
      window.removeEventListener("mousedown", handleDown);
      window.removeEventListener("keydown", handleEsc);
    };
  }, [displayOpen, singOpen]);

  const singActive = hasStems && vocalLevel < 0.98;

  return (
    <div
      ref={containerRef}
      className="pointer-events-auto fixed bottom-6 right-6 z-30 flex items-center gap-2.5"
    >
      {/* Apple Music Sing (Vocal Stem Slider) */}
      <div className="relative">
        <AnimatePresence>
          {singOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.9, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.92, y: 8 }}
              transition={{ type: "spring", stiffness: 420, damping: 28 }}
              className="glass-panel absolute bottom-12 left-1/2 flex -translate-x-1/2 flex-col items-center gap-3 rounded-2xl px-3.5 py-4"
            >
              <span className="text-[11px] font-semibold text-white/80">Vocals</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round(vocalLevel * 100)}
                onChange={(e) => setVocalLevel(Number(e.target.value) / 100)}
                aria-label="Vocal stem level"
                className="h-28 w-2 cursor-pointer accent-white [writing-mode:vertical-lr] [direction:rtl]"
              />
              <span className="text-[11px] font-medium text-white/60 tabular-nums">
                {Math.round(vocalLevel * 100)}%
              </span>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          disabled={!hasStems}
          onClick={() => {
            setSingOpen((s) => !s);
            setDisplayOpen(false);
          }}
          title={
            hasStems
              ? "Apple Music Sing — adjust vocal stem"
              : "Vocal stem mixer available once stems are loaded"
          }
          className={`glass-pill glass-button flex h-10 w-10 items-center justify-center rounded-full transition-all disabled:opacity-35 ${
            singActive ? "ring-1 ring-white/60 bg-white/25 text-white" : "text-white/85"
          }`}
        >
          <Mic className="h-[17px] w-[17px]" />
        </motion.button>
      </div>

      {/* A/文 Lyrics Layers & Pronunciation Popover */}
      <div className="relative">
        <AnimatePresence>
          {displayOpen && (
            <motion.div
              initial={{ opacity: 0, scale: 0.92, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 8 }}
              transition={{ type: "spring", stiffness: 420, damping: 30 }}
              className="glass-panel absolute bottom-12 right-0 w-72 origin-bottom-right rounded-2xl p-3.5 text-xs text-white"
            >
              <div className="mb-2.5 text-[11px] font-semibold uppercase tracking-wider text-white/45">
                Primary Display
              </div>

              {/* Segmented Primary Switcher */}
              <div className="relative grid grid-cols-2 rounded-xl bg-white/[0.08] p-1">
                {(
                  [
                    { id: "native", label: "Original" },
                    { id: "romanized", label: "Romaji" },
                  ] as const
                ).map((opt) => {
                  const active = lyricsPrefs.primary === opt.id;
                  const disabled = opt.id === "romanized" && !hasRomaji && Boolean(activeSong);
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      disabled={disabled}
                      onClick={() => updateLyricsPrefs({ primary: opt.id })}
                      className={`relative z-10 rounded-lg py-1.5 text-xs font-medium transition-colors disabled:opacity-35 ${
                        active ? "text-white" : "text-white/60 hover:text-white/85"
                      }`}
                    >
                      {active && (
                        <motion.span
                          layoutId="primary-display-pill"
                          transition={{ type: "spring", stiffness: 420, damping: 32 }}
                          className="absolute inset-0 -z-10 rounded-lg bg-white/20 shadow-sm"
                        />
                      )}
                      {opt.label}
                    </button>
                  );
                })}
              </div>

              <div className="my-3 h-px bg-white/10" />

              <div className="flex flex-col gap-2">
                <ToggleRow
                  label={
                    lyricsPrefs.primary === "romanized"
                      ? "Show Original Text"
                      : "Show Romaji / Pronunciation"
                  }
                  checked={lyricsPrefs.showSecondaryPair}
                  disabled={!hasRomaji && Boolean(activeSong)}
                  onChange={(checked) => updateLyricsPrefs({ showSecondaryPair: checked })}
                />

                <ToggleRow
                  label="Show Translation"
                  checked={lyricsPrefs.showTranslation}
                  disabled={availableTranslations.length === 0 && Boolean(activeSong)}
                  onChange={(checked) => updateLyricsPrefs({ showTranslation: checked })}
                />

                {lyricsPrefs.showTranslation && availableTranslations.length > 1 && (
                  <div className="flex flex-wrap gap-1.5 pl-1 pt-0.5">
                    {availableTranslations.map((lang) => (
                      <button
                        key={lang}
                        type="button"
                        onClick={() => updateLyricsPrefs({ translationLang: lang })}
                        className={`rounded-full px-2.5 py-0.5 text-[11px] font-medium transition-colors ${
                          lyricsPrefs.translationLang === lang
                            ? "bg-white/25 text-white"
                            : "bg-white/[0.07] text-white/60 hover:text-white"
                        }`}
                      >
                        {formatLanguageName(lang)}
                      </button>
                    ))}
                  </div>
                )}

                <ToggleRow
                  label="Show IPA Phonetics"
                  checked={lyricsPrefs.showIpa}
                  disabled={!hasIpa && Boolean(activeSong)}
                  onChange={(checked) => updateLyricsPrefs({ showIpa: checked })}
                />
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <motion.button
          type="button"
          whileTap={{ scale: 0.9 }}
          onClick={() => {
            setDisplayOpen((d) => !d);
            setSingOpen(false);
          }}
          title="Lyrics display, romaji, translation & IPA"
          className={`glass-pill glass-button flex h-10 w-10 items-center justify-center rounded-full transition-colors ${
            displayOpen || lyricsPrefs.showTranslation || lyricsPrefs.showIpa
              ? "bg-white/25 text-white"
              : "text-white/85"
          }`}
        >
          <Languages className="h-[17px] w-[17px]" />
        </motion.button>
      </div>

      {/* Segmented Lyrics / Queue & Library Pill */}
      <div className="glass-pill relative flex h-10 items-center rounded-full p-1">
        <button
          type="button"
          onClick={() => setRightView("lyrics")}
          title="Lyrics view"
          className={`relative z-10 flex h-8 w-10 items-center justify-center rounded-full transition-colors ${
            rightView === "lyrics" ? "text-[#1c1a19]" : "text-white/75 hover:text-white"
          }`}
        >
          {rightView === "lyrics" && (
            <motion.span
              layoutId="right-view-pill"
              transition={{ type: "spring", stiffness: 440, damping: 32 }}
              className="absolute inset-0 -z-10 rounded-full bg-white/90 shadow-sm"
            />
          )}
          <MessageSquareQuote className="h-[17px] w-[17px]" />
        </button>

        <button
          type="button"
          onClick={() => setRightView("library")}
          title="Library & Queue"
          className={`relative z-10 flex h-8 w-10 items-center justify-center rounded-full transition-colors ${
            rightView === "library" ? "text-[#1c1a19]" : "text-white/75 hover:text-white"
          }`}
        >
          {rightView === "library" && (
            <motion.span
              layoutId="right-view-pill"
              transition={{ type: "spring", stiffness: 440, damping: 32 }}
              className="absolute inset-0 -z-10 rounded-full bg-white/90 shadow-sm"
            />
          )}
          <ListMusic className="h-[17px] w-[17px]" />
          {activeJobsCount > 0 && (
            <span className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(52,211,153,0.9)]" />
          )}
        </button>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  disabled,
  onChange,
}: {
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="flex w-full items-center justify-between rounded-xl px-1.5 py-1 text-left transition-colors hover:bg-white/[0.06] disabled:opacity-35"
    >
      <span className="text-[12px] font-medium text-white/85">{label}</span>
      <span
        className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors duration-200 ${
          checked ? "bg-white/90" : "bg-white/20"
        }`}
      >
        <motion.span
          layout
          transition={{ type: "spring", stiffness: 500, damping: 32 }}
          className={`inline-block h-3.5 w-3.5 rounded-full shadow-sm ${
            checked ? "translate-x-[19px] bg-[#181615]" : "translate-x-[3px] bg-white"
          }`}
        />
      </span>
    </button>
  );
}
