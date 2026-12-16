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
  <a href="#installation">Installation</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#keyboard-shortcuts">Shortcuts</a> ·
  <a href="#quick-start">Quick Start</a> ·
  <a href="#supported-pre-release-targets">Pre-Release Targets</a> ·
  <a href="#local-release-flow--requirements">Release Flow</a>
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

<div align="center">
  <img width="720" height="469" alt="demo" src="https://github.com/user-attachments/assets/edea3681-87d6-497d-9b8b-fad895903a30" />
</div>

## Installation

Download the installer for your platform from the [Latest Release](https://github.com/zzzerokyute/kashi/releases/latest) (or browse [All Releases / Pre-Releases](https://github.com/zzzerokyute/kashi/releases)).

Kashi bundles `uv`, `ffmpeg`, and `crispasr` directly inside the app — **no external prerequisites are required**. An internet connection is only needed on first launch to lazily bootstrap [`utakit`](https://github.com/zzzerokyute/utakit) and download ML model weights into Kashi's local cache.

### macOS

1. Download the `.dmg` (`aarch64` / `universal`) from [Latest Release](https://github.com/zzzerokyute/kashi/releases/latest) or [Pre-Releases](https://github.com/zzzerokyute/kashi/releases).
2. Open the `.dmg` and drag **Kashi.app** into **Applications**.
3. Since pre-release builds are unsigned, clear the quarantine attribute before first launch:
   ```bash
   xattr -cr /Applications/Kashi.app
   ```

### Windows

1. Download the `.exe` (NSIS) or `.msi` installer from [Latest Release](https://github.com/zzzerokyute/kashi/releases/latest) or [Pre-Releases](https://github.com/zzzerokyute/kashi/releases).
2. Run the installer (if SmartScreen prompts for an unsigned pre-release, choose **More info → Run anyway**).
3. Launch **Kashi** from the Start Menu (WebView2 is built into Windows 11).

### Linux

- **Debian / Ubuntu (`.deb`)**:
  ```bash
  sudo apt install ./Kashi_*.deb
  ```
- **Fedora / RHEL (`.rpm`)**:
  ```bash
  sudo dnf install ./Kashi-*.rpm
  ```
- **AppImage (`.AppImage`)**:
  ```bash
  chmod +x Kashi_*.AppImage
  ./Kashi_*.AppImage
  ```

### Verify Downloads (SHA-256 & GPG)

Each release includes `SHA256SUMS` and a detached GPG signature `SHA256SUMS.asc` (signed with maintainer key `3AD35BB441AEA570A32B209D1EC3F5348B0F4AF6`):

- **macOS / Linux**:
  ```bash
  shasum -a 256 -c --ignore-missing SHA256SUMS   # or: sha256sum -c --ignore-missing SHA256SUMS
  gpg --verify SHA256SUMS.asc SHA256SUMS
  ```
- **Windows (PowerShell)**:
  ```powershell
  Get-FileHash .\Kashi_* -Algorithm SHA256
  ```
  Compare the output against `SHA256SUMS` (and optionally verify `SHA256SUMS.asc` with Gpg4win / `gpg --verify`).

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

## Supported Pre-Release Targets

| Host Triplet | OS & Architecture | Bundle Formats | Build Host | Script |
| --- | --- | --- | --- | --- |
| `aarch64-apple-darwin` | macOS (Apple Silicon) | `.dmg`, `.app` | Native macOS | `pnpm tauri:build:macos-arm64` |
| `x86_64-apple-darwin` | macOS (Intel) | `.dmg`, `.app` | Native macOS (`rustup target add x86_64-apple-darwin`) | `pnpm tauri:build:macos-x64` |
| `universal-apple-darwin` | macOS (Universal) | `.dmg`, `.app` | Native macOS | `pnpm tauri:build:macos-universal` |
| `x86_64-pc-windows-msvc` | Windows 10/11 (x64) | `.exe` (NSIS), `.msi` | Windows VM / MSVC | `pnpm tauri:build:win-x64` |
| `aarch64-pc-windows-msvc` | Windows 11 (ARM64) | `.exe` (NSIS), `.msi` | VMPal `default-windows` | `pnpm tauri:build:win-arm64` |
| `aarch64-unknown-linux-gnu` | Linux (ARM64) | `.deb`, `.rpm`, `.AppImage` | VMPal `default-linux-ubuntu` | `pnpm tauri:build:linux-arm64` |
| `x86_64-unknown-linux-gnu` | Linux (x64) | `.deb`, `.rpm`, `.AppImage` | Linux x64 host / container | `pnpm tauri:build:linux-x64` |

## Local Release Flow & Requirements

### 1. Build Prerequisites

- **All platforms**: `node >= 24`, `pnpm`, `rust` (`>= 1.92`), and target Rust toolchains (`rustup target add <triplet>`).
- **macOS**: Xcode Command Line Tools (`xcode-select --install`).
- **Windows**: Visual Studio Build Tools (MSVC + Windows SDK) and WebView2 Runtime.
- **Linux (Ubuntu/Debian)**:
  ```bash
  sudo apt-get update && sudo apt-get install -y \
    libwebkit2gtk-4.1-dev build-essential curl wget file \
    libxdo-dev libssl-dev libayatana-appindicator3-dev librsvg2-dev
  ```

### 2. Bundled Runtime Binaries

Before building release bundles, stage `uv`, `uvx`, static `ffmpeg`, and `crispasr` (plus sibling `.dylib` / `.so*` / `.dll` runtime libraries) into `src-tauri/resources/bin/`:

- macOS / Linux: `./scripts/bundle-utakit.sh`
- Windows (PowerShell): `.\scripts\bundle-utakit.ps1`

End users do not need any pre-installed runtime tools; `utakit` and ML model weights (`Mel-Band RoFormer`, `MMS_FA`, `faster-whisper`, `MADLAD-400`) are lazily fetched into Kashi's local cache on first launch/use.

### 3. Build, Hash, Sign & Publish Locally

1. Verify types, lint, static export, and Rust compilation:
   ```bash
   pnpm run typecheck && pnpm lint && pnpm build
   cargo check --manifest-path src-tauri/Cargo.toml
   ```
2. Export the Tauri updater signing key (generated once via `pnpm tauri signer generate -w ~/.tauri/kashi.key --ci`, keep `~/.tauri/kashi.key` secret and backed up) and build signed installers + updater bundles (`.app.tar.gz`, `-setup.exe`, `.AppImage` + `.sig`) on each target host:
   ```bash
   export TAURI_SIGNING_PRIVATE_KEY="$(cat ~/.tauri/kashi.key)"
   ./scripts/bundle-utakit.sh && pnpm tauri:build:macos-arm64
   ./scripts/bundle-utakit.sh && pnpm tauri:build:linux-arm64
   ```
   ```powershell
   $env:TAURI_SIGNING_PRIVATE_KEY = Get-Content "$HOME\.tauri\kashi.key" -Raw
   .\scripts\bundle-utakit.ps1; pnpm tauri:build:win-x64
   ```
3. Collect the built installers, updater bundles, and `.sig` files into a local `dist-release/` folder, generate the Tauri updater manifest `latest.json`, generate `SHA256SUMS`, and detach-sign the checksum manifest with GPG:
   ```bash
   node scripts/generate-latest-json.mjs --version 0.1.0 --tag v0.1.0 --dir dist-release
   (cd dist-release && shasum -a 256 -- * > SHA256SUMS)
   gpg --armor --detach-sign dist-release/SHA256SUMS
   ```
   > **Notes**:
   > - `tauri-plugin-updater` checks `https://github.com/zzzerokyute/kashi/releases/latest/download/latest.json`, which GitHub serves from the latest **non-prerelease** release.
   > - GPG signing (`SHA256SUMS.asc`) verifies release integrity and maintainer authenticity. OS-level code signing / notarization (Apple Developer ID + `notarytool` on macOS, Authenticode on Windows) is separate and not yet enabled on alpha pre-releases.
4. Publish (or update with `--clobber`) a GitHub release directly from this machine:
   ```bash
   gh release create v0.1.0-alpha.1 dist-release/* \
     --target devel \
     --prerelease \
     --title "Kashi v0.1.0-alpha.1" \
     --generate-notes
   ```
