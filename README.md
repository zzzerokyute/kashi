<div align="center">

<img src="assets/readme-banner.png" alt="kashi — local-first synced lyrics & karaoke player" width="100%" />

![Tauri 2](https://img.shields.io/badge/Tauri-2.13-FFC131?style=flat-square)
![Next.js 16](https://img.shields.io/badge/Next.js-16.5-111827?style=flat-square)
![React 19](https://img.shields.io/badge/React-19.3-0EA5E9?style=flat-square)
![Tailwind CSS v4](https://img.shields.io/badge/Tailwind_CSS-v4-38BDF8?style=flat-square)
![Motion](https://img.shields.io/badge/Motion-15-F59E0B?style=flat-square)
![utakit](https://img.shields.io/badge/backend-utakit-EF4444?style=flat-square)

# kashi

<p>
  <b>Paste any song link and listen with animated line-by-line lyrics, romaji, IPA, translations, and stem-mixed karaoke.</b>
  Named after <i>kashi</i> (歌詞, Japanese for song lyrics), <code>kashi</code> is a local-first desktop player powered by <a href="https://github.com/zzzerokyute/utakit"><code>utakit</code></a>.
</p>

<p>
  <a href="#overview">Overview</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#production-bundling">Bundling</a>
</p>

</div>

---

## Overview

`kashi` pairs a calm, Apple Music–inspired macOS desktop interface with `utakit`'s local stem-separation and lyric-alignment engine—no remote APIs or cloud accounts required:

- **Instant Local Startup & Managed `utakit` Runtime**: Tauri reads existing `song.json` records and streams stems/artwork directly from disk via `kashi-media://` at launch (< 50ms) while spawning `utakit serve` in the background (via `uvx` or a bundled venv), with clean process-group teardown on exit.
- **Liquid Glass Player & Dithered Ambient Canvas**: Extracts dominant colors from each track's cover art into a GPU-composited, dithered mesh gradient with Apple Music–proportioned Liquid Glass controls and spring-scaled cover art.
- **Animated Line-by-Line Synced Lyrics**: Smooth focal scrolling with depth-of-field blur on surrounding lines, hover de-blur, click-to-seek, manual scroll grace, and animated instrumental break dots.
- **Layered Pronunciation & Translations**: Switch the primary display between **Original** script and **Romaji / Pronunciation**, and reveal **Secondary Pairs**, **Translations**, and **IPA Phonetics** on demand.
- **Sample-Accurate Dual-Stem Sing Mixer**: Schedules `instrumental.wav` and `vocals.wav` via Web Audio `AudioBufferSourceNode`s locked to the same hardware clock (zero drift) with a real-time vocal level slider (100% down to 0% karaoke).
- **Effortless Link Queueing & Native Polish**: Paste or drag-and-drop YouTube / `yt-dlp` links (`⌘V`) with instant metadata prefetching, live SSE + fallback progress tracking, `.lrc` / `.ass` / `.vtt` exports, and macOS Control Center / media key integration.

## Architecture

```mermaid
flowchart LR
  UI["Next.js Static Export UI (React 19 + Motion)"] -->|"Tauri IPC + kashi-media://"| Rust["Tauri 2 Backend Manager (Rust)"]
  UI -->|"HTTP + SSE (127.0.0.1)"| Server["utakit serve (FastAPI)"]
  UI -->|"AudioBufferSourceNode Sync"| Stems["instrumental.wav + vocals.wav"]
  Rust -->|"Instant read & serve"| Data["AppData/songs/<id>/song.json"]
  Rust -->|"Spawns, health-checks & tears down"| Server
  Server -->|"Writes"| Data
  Server -->|"Lazy weights"| Cache["AppCache/models (HF / Torch)"]
```

### Repository Layout

```text
app/
  layout.tsx                  Root dark shell & font setup
  page.tsx                    Static export entry mounting <KashiApp />
  globals.css                 Tailwind v4 + Liquid Glass utilities & ambient keyframes
components/
  KashiApp.tsx                Main layout, keyboard shortcuts, drag-and-drop & Focus mini-player
  TopBar.tsx                  Fullscreen-aware macOS overlay bar, actions & volume capsule
  NowPlayingPanel.tsx         Spring-scaled cover art, scrubbable timeline, transport & exports
  LyricsView.tsx              Depth-of-field animated line-by-line lyrics & instrumental dots
  LibraryQueueView.tsx        Live SSE job progress cards, search & local song library
  BottomControls.tsx          Sing vocal slider, A/文 display popover & Lyrics/Library switcher
  AddSongModal.tsx            Multi-URL paste sheet with live track preview & translation picker
  SettingsModal.tsx           Backend diagnostics, storage usage & Finder shortcut
  AmbientBackground.tsx       Dithered artwork-extracted mesh gradient background
  EmptyState.tsx              First-run paste prompt
lib/
  audio-engine.ts             Sample-accurate dual-stem Web Audio engine
  player-store.tsx            Player state, external rAF clock, Media Session & SSE/poll sync
  utakit-client.ts            Typed REST, SSE & Tauri IPC client
  url-meta.ts                 Cached URL metadata prefetcher for paste/queue previews
  color-extract.ts            Offscreen canvas palette extractor
  format.ts                   Time, language & pipeline stage formatters
  types.ts                    utakit schema v2 & UI preference types
src-tauri/src/
  backend.rs                  Local utakit lifecycle, real binary resolution & storage IPC
  lib.rs                      Tauri setup, kashi-media:// protocol & clean exit teardown
scripts/
  bundle-utakit.sh            Standalone utakit + ffmpeg/crispasr bundler (macOS / Linux)
  bundle-utakit.ps1           Standalone utakit + ffmpeg/crispasr bundler (Windows)
assets/
  app-icon.png                Apple HIG 3-card Liquid Glass macOS app icon
  readme-banner.png           README banner artwork
```

## Keyboard Shortcuts

| Key | Action |
| --- | --- |
| `Space` | Play / Pause |
| `←` / `→` | Seek ±5 seconds |
| `↑` / `↓` | Adjust volume |
| `M` | Mute / Unmute |
| `⌘V` / `Ctrl+V` | Quick-add URL from clipboard |
| `Esc` | Close active modal or popover |

## Quick Start

### Prerequisites

- `mise` (installs Node 24, `pnpm`, Python 3.14, Rust, `uv`, `ffmpeg`, and `crispasr` via [mise.toml](mise.toml))

### Setup & Run

```bash
mise install
pnpm install
pnpm tauri:dev
```

To run against a local `utakit` checkout instead of fetching via `uvx`:

```bash
KASHI_UTAKIT_DIR=../utakit pnpm tauri:dev
```

Verify types, lint, static export, and Rust compilation:

```bash
pnpm exec tsc --noEmit
pnpm lint
pnpm build
cargo check --manifest-path src-tauri/Cargo.toml
```

## Production Bundling & Local Releases

Kashi supports **macOS**, **Windows**, and **Linux** builds. Stage a standalone `utakit` virtual environment plus `ffmpeg` and `crispasr` into `src-tauri/resources/` before building the desktop bundle (ML models remain lazily downloaded on first song processing):

```bash
# macOS / Linux
./scripts/bundle-utakit.sh
pnpm tauri:build
```

```powershell
# Windows (PowerShell)
.\scripts\bundle-utakit.ps1
pnpm tauri:build
```

Publish built installers/archives directly from your machine via GitHub CLI:

```bash
gh release create v0.1.0 src-tauri/target/release/bundle/**/* --generate-notes
```
