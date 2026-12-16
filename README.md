# Kashi

Local-first macOS desktop lyrics & karaoke player powered by [`utakit`](https://github.com/zzzerokyute/utakit), Tauri 2, and Next.js.

## Development

```bash
mise install
pnpm install
pnpm tauri:dev
```

To point Kashi at a local `utakit` checkout during development:

```bash
KASHI_UTAKIT_DIR=../utakit pnpm tauri:dev
```

## Production Bundling

To stage a standalone `utakit` environment and `ffmpeg` / `crispasr` binaries into `src-tauri/resources/` before building the app bundle (ML models remain lazily downloaded on first song processing):

```bash
./scripts/bundle-utakit.sh
pnpm tauri:build
```
