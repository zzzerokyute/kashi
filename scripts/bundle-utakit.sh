#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
RES_DIR="$ROOT_DIR/src-tauri/resources"
UTAKIT_DIR="$RES_DIR/utakit"
BIN_DIR="$RES_DIR/bin"
UTAKIT_SPEC="${UTAKIT_SPEC:-utakit[server] @ git+https://github.com/zzzerokyute/utakit.git}"

rm -rf "$UTAKIT_DIR" "$BIN_DIR"
mkdir -p "$BIN_DIR"

echo "Creating standalone utakit venv in $UTAKIT_DIR..."
uv venv --python 3.14 "$UTAKIT_DIR"
uv pip install --python "$UTAKIT_DIR/bin/python" "$UTAKIT_SPEC"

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

  if [ -z "$candidate" ]; then
    candidate="$(command -v "$name" || true)"
  fi

  if [ -n "$candidate" ] && [ -f "$candidate" ]; then
    cp -L "$candidate" "$BIN_DIR/$name"
    chmod +x "$BIN_DIR/$name"
    echo "Bundled $name -> $BIN_DIR/$name"
  else
    echo "Warning: could not locate $name to bundle" >&2
  fi
}

copy_real_bin "ffmpeg" "ffmpeg" "bin/ffmpeg"
copy_real_bin "crispasr" "github-crisp-strobe-crisp-asr" "crispasr"

echo "Done. Configure bundle.resources in src-tauri/tauri.conf.json or run pnpm tauri:build."
