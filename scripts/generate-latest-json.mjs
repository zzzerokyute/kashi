#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";

function parseArgs(argv) {
  const args = {
    repo: "zzzerokyute/kashi",
    notes: "",
  };

  for (let i = 0; i < argv.length; i += 1) {
    const flag = argv[i];
    const value = argv[i + 1];
    if (!flag.startsWith("--") || value == null) continue;
    switch (flag) {
      case "--version":
        args.version = value;
        i += 1;
        break;
      case "--tag":
        args.tag = value;
        i += 1;
        break;
      case "--dir":
        args.dir = value;
        i += 1;
        break;
      case "--repo":
        args.repo = value;
        i += 1;
        break;
      case "--notes":
        args.notes = value;
        i += 1;
        break;
      case "--out":
        args.out = value;
        i += 1;
        break;
      default:
        break;
    }
  }

  return args;
}

function detectPlatforms(filename) {
  const lower = filename.toLowerCase();
  if (lower.endsWith(".app.tar.gz")) {
    if (lower.includes("universal")) return ["darwin-aarch64", "darwin-x86_64"];
    if (lower.includes("aarch64") || lower.includes("arm64")) return ["darwin-aarch64"];
    if (lower.includes("x64") || lower.includes("x86_64")) return ["darwin-x86_64"];
  }
  if (lower.endsWith("-setup.exe") || lower.endsWith(".nsis.zip")) {
    if (lower.includes("arm64") || lower.includes("aarch64")) return ["windows-aarch64"];
    if (lower.includes("x64") || lower.includes("x86_64")) return ["windows-x86_64"];
  }
  if (lower.endsWith(".appimage")) {
    if (lower.includes("aarch64") || lower.includes("arm64")) return ["linux-aarch64"];
    if (lower.includes("amd64") || lower.includes("x86_64") || lower.includes("x64")) {
      return ["linux-x86_64"];
    }
  }
  return [];
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  if (!args.version || !args.tag || !args.dir) {
    console.error(
      "Usage: node scripts/generate-latest-json.mjs --version <semver> --tag <git-tag> --dir <artifacts-dir> [--repo owner/repo] [--notes text] [--out path]",
    );
    process.exit(1);
  }

  const dir = path.resolve(args.dir);
  const outPath = path.resolve(args.out || path.join(dir, "latest.json"));
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const platforms = {};

  for (const entry of entries) {
    if (!entry.isFile() || entry.name.endsWith(".sig")) continue;
    const sigPath = path.join(dir, `${entry.name}.sig`);
    if (!fs.existsSync(sigPath)) continue;

    const matchedPlatforms = detectPlatforms(entry.name);
    if (matchedPlatforms.length === 0) continue;

    const signature = fs.readFileSync(sigPath, "utf8").trim();
    const url = `https://github.com/${args.repo}/releases/download/${args.tag}/${encodeURIComponent(entry.name)}`;

    for (const key of matchedPlatforms) {
      if (!platforms[key]) {
        platforms[key] = { signature, url };
      }
    }
  }

  if (Object.keys(platforms).length === 0) {
    console.error(`No signed updater artifacts (.app.tar.gz / -setup.exe / .AppImage + .sig) found in ${dir}`);
    process.exit(1);
  }

  const manifest = {
    version: args.version,
    notes: args.notes || `Kashi ${args.tag}`,
    pub_date: new Date().toISOString(),
    platforms,
  };

  fs.writeFileSync(outPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
  console.log(`Generated ${outPath} with platforms: ${Object.keys(platforms).join(", ")}`);
}

main();
