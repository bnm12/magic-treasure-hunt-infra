import { createHash } from "node:crypto";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix, relative, resolve } from "node:path";

const PRECACHE_MARKER_RE =
  /\/\* __PRECACHE_CONFIG_START__ \*\/[\s\S]*?\/\* __PRECACHE_CONFIG_END__ \*\//;
const HUNT_JSON_RE = /^hunts\/(\d{4})\/hunt\.json$/;
const EXCLUDED_ROOT_FILES = new Set(["sw.js", "management-sw.js", "icons.svg"]);

function walkFiles(rootDir, currentDir = rootDir, files = []) {
  for (const entry of readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = join(currentDir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(rootDir, fullPath, files);
    } else if (entry.isFile()) {
      files.push(relative(rootDir, fullPath).replace(/\\/g, "/"));
    }
  }
  return files;
}

function resolveHuntImageRef(year, rawRef, allFileSet) {
  if (typeof rawRef !== "string") return null;
  const trimmed = rawRef.trim();
  if (
    !trimmed ||
    trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    /^[a-zA-Z][a-zA-Z\d+.-]*:/.test(trimmed)
  ) {
    return null;
  }
  const cleanRef = trimmed.split(/[?#]/, 1)[0];
  if (!cleanRef) return null;

  const normalized = posix.normalize(posix.join("hunts", year, cleanRef));
  if (normalized.startsWith("..") || !allFileSet.has(normalized)) {
    return null;
  }
  return normalized;
}

function collectHuntImages(outDir, huntJsonPath, year, allFileSet) {
  let parsed;
  try {
    parsed = JSON.parse(readFileSync(resolve(outDir, huntJsonPath), "utf8"));
  } catch {
    return [];
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    return [];
  }

  const refs = [parsed.image];
  if (parsed.spots && typeof parsed.spots === "object" && !Array.isArray(parsed.spots)) {
    for (const spot of Object.values(parsed.spots)) {
      if (spot && typeof spot === "object" && !Array.isArray(spot)) {
        refs.push(spot.image);
      }
    }
  }

  const resolved = [];
  for (const ref of refs) {
    const relPath = resolveHuntImageRef(year, ref, allFileSet);
    if (relPath) resolved.push(relPath);
  }
  return resolved;
}

function shouldIncludeNonHuntFile(relPath) {
  const lower = relPath.toLowerCase();
  if (lower.endsWith(".map") || lower.endsWith(".md")) return false;
  if (relPath.startsWith("pwa/")) return false;
  if (relPath.startsWith("assets/")) return true;
  if (EXCLUDED_ROOT_FILES.has(relPath)) return false;
  // Source icon SVGs are not loaded at runtime (manifests reference the rendered PNGs).
  if (/^icon-[^/]+\.svg$/i.test(relPath)) return false;
  return true;
}

export function buildPrecacheManifest(outDir) {
  const allFiles = walkFiles(outDir);
  const allFileSet = new Set(allFiles);
  const included = new Set();

  for (const relPath of allFiles) {
    if (relPath.startsWith("hunts/")) {
      const match = relPath.match(HUNT_JSON_RE);
      if (!match) continue;
      included.add(relPath);
      for (const imagePath of collectHuntImages(outDir, relPath, match[1], allFileSet)) {
        included.add(imagePath);
      }
      continue;
    }

    if (shouldIncludeNonHuntFile(relPath)) {
      included.add(relPath);
    }
  }

  const assets = [...included].sort();
  const hash = createHash("sha256");
  let totalBytes = 0;

  for (const assetPath of assets) {
    const content = readFileSync(resolve(outDir, assetPath));
    totalBytes += content.byteLength;
    hash.update(assetPath);
    hash.update("\0");
    hash.update(content);
    hash.update("\0");
  }

  return {
    version: hash.digest("hex").slice(0, 12),
    assets,
    totalBytes,
  };
}

export function injectPrecacheConfig(swSource, config) {
  if (!PRECACHE_MARKER_RE.test(swSource)) {
    throw new Error("Service worker template is missing precache config markers");
  }
  const serialized = JSON.stringify(config, null, 2);
  return swSource.replace(
    PRECACHE_MARKER_RE,
    `/* __PRECACHE_CONFIG_START__ */ ${serialized} /* __PRECACHE_CONFIG_END__ */`,
  );
}

export function swPrecachePlugin({ buildId }) {
  let outDir = "";

  return {
    name: "sw-precache-manifest",
    apply: "build",
    configResolved(config) {
      outDir = resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const swPath = resolve(outDir, "sw.js");
      const { version, assets } = buildPrecacheManifest(outDir);
      const swSource = readFileSync(swPath, "utf8");
      const injected = injectPrecacheConfig(swSource, {
        version,
        buildId,
        assets,
      });
      writeFileSync(swPath, injected, "utf8");
    },
  };
}
