#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RES_DIR="$ROOT_DIR/src-tauri/resources"
BIN_DIR="$RES_DIR/bin"

rm -rf "$RES_DIR/utakit" "$BIN_DIR"
mkdir -p "$BIN_DIR"

copy_real_bin() {
  local name="$1"
  local mise_dir="$2"
  local sub_path="$3"

  local candidate=""
  if [ -f "$HOME/.local/share/mise/installs/$mise_dir/latest/$sub_path" ]; then
    candidate="$HOME/.local/share/mise/installs/$mise_dir/latest/$sub_path"
  elif [ -d "$HOME/.local/share/mise/installs/$mise_dir" ]; then
    candidate="$(find "$HOME/.local/share/mise/installs/$mise_dir" -path "*/$sub_path" -type f 2>/dev/null | sort | tail -n 1 || true)"
  fi

  if [ -z "$candidate" ] && command -v mise >/dev/null 2>&1; then
    candidate="$(mise which "$name" 2>/dev/null || true)"
  fi

  if [ -z "$candidate" ]; then
    local clean_path
    clean_path="$(printf '%s' "$PATH" | tr ':' '\n' | grep -v 'mise/shims' | paste -sd ':' -)"
    candidate="$(PATH="$clean_path" command -v "$name" || true)"
  fi

  if [ -n "$candidate" ] && [ -f "$candidate" ]; then
    cp -L "$candidate" "$BIN_DIR/$name"
    chmod +x "$BIN_DIR/$name"
    echo "Bundled $name -> $BIN_DIR/$name"
  else
    echo "Warning: could not locate $name to bundle" >&2
  fi
}

copy_real_bin "uv" "uv" "uv"
copy_real_bin "uvx" "uv" "uvx"
copy_real_bin "ffmpeg" "ffmpeg" "bin/ffmpeg"
copy_real_bin "crispasr" "github-crisp-strobe-crisp-asr" "crispasr"

# Copy sibling libc2pa_c.dylib next to crispasr when present (macOS / Linux)
if [ -f "$HOME/.local/share/mise/installs/github-crisp-strobe-crisp-asr/latest/libc2pa_c.dylib" ]; then
  cp -L "$HOME/.local/share/mise/installs/github-crisp-strobe-crisp-asr/latest/libc2pa_c.dylib" "$BIN_DIR/libc2pa_c.dylib"
  echo "Bundled libc2pa_c.dylib -> $BIN_DIR/libc2pa_c.dylib"
fi

# On macOS, ensure ffmpeg does not depend on @rpath or /opt/homebrew dylibs
if [ "$(uname -s)" = "Darwin" ] && [ -f "$BIN_DIR/ffmpeg" ]; then
  if otool -L "$BIN_DIR/ffmpeg" | grep -qE '(@rpath|/opt/homebrew|/usr/local)/'; then
    arch="$(uname -m)"
    ffmpeg_arch="arm64"
    if [ "$arch" = "x86_64" ]; then
      ffmpeg_arch="x64"
    fi
    echo "Local ffmpeg has non-system dylibs; downloading static ffmpeg-darwin-$ffmpeg_arch..."
    curl -fsSL -L "https://github.com/eugeneware/ffmpeg-static/releases/latest/download/ffmpeg-darwin-$ffmpeg_arch" -o "$BIN_DIR/ffmpeg"
    chmod +x "$BIN_DIR/ffmpeg"
    echo "Bundled static ffmpeg -> $BIN_DIR/ffmpeg"
  fi
fi

echo "Done. Staged runtime binaries in $BIN_DIR."
