import { afterEach, describe, expect, it } from "vitest";
import { buildPrecacheManifest, injectPrecacheConfig } from "../../pwa/precacheManifest.mjs";
import { createTempDistFixture, type TempDistFixture } from "../../pwa/swTestHarness.mjs";

const fixtures: TempDistFixture[] = [];

function makeFixture(files: Record<string, string>): TempDistFixture {
  const fixture = createTempDistFixture(files);
  fixtures.push(fixture);
  return fixture;
}

afterEach(() => {
  while (fixtures.length > 0) {
    fixtures.pop()?.cleanup();
  }
});

describe("buildPrecacheManifest", () => {
  it("includes runtime files and hunt.json-referenced images while excluding screenshots, unreferenced JPGs, source SVGs, READMEs, maps, and sw.js", () => {
    const fixture = makeFixture({
      "index.html": "<html>main</html>",
      "management/index.html": "<html>management</html>",
      "manifest.webmanifest": "{}",
      "management-manifest.webmanifest": "{}",
      "favicon.svg": "<svg/>",
      "apple-touch-icon.png": "png",
      "icon-192.png": "png",
      "icon-512.png": "png",
      "icon-192.svg": "<svg>unused</svg>",
      "icon-512.svg": "<svg>unused</svg>",
      "icons.svg": "<svg>template</svg>",
      "sw.js": "// worker",
      "management-sw.js": "// old worker",
      "assets/main-abc123.js": "console.log('main');",
      "assets/main-abc123.js.map": "{}",
      "assets/style-def456.css": "body{}",
      "assets/cinzel-latin-400.woff2": "woff2",
      "pwa/install-mobile.png": "huge-screenshot",
      "pwa/install-wide.png": "wide-screenshot",
      "pwa/install-mobile.svg": "<svg/>",
      "hunts/README.md": "# Hunts",
      "hunts/2025/hunt.json": JSON.stringify({
        year: 2025,
        image: "images/hunt-banner.svg",
        spots: {
          "1": { image: "images/1-oak.svg" },
          "2": { image: "https://external.example/ignored.png" },
        },
      }),
      "hunts/2025/images/hunt-banner.svg": "<svg>banner</svg>",
      "hunts/2025/images/hunt-banner.jpg": "unreferenced-jpg",
      "hunts/2025/images/1-oak.svg": "<svg>oak</svg>",
      "hunts/2025/images/1-oak.jpg": "unreferenced-jpg",
    });

    const manifest = buildPrecacheManifest(fixture.dir);

    expect(manifest.assets).toEqual([
      "apple-touch-icon.png",
      "assets/cinzel-latin-400.woff2",
      "assets/main-abc123.js",
      "assets/style-def456.css",
      "favicon.svg",
      "hunts/2025/hunt.json",
      "hunts/2025/images/1-oak.svg",
      "hunts/2025/images/hunt-banner.svg",
      "icon-192.png",
      "icon-512.png",
      "index.html",
      "management-manifest.webmanifest",
      "management/index.html",
      "manifest.webmanifest",
    ]);
    expect(manifest.version).toMatch(/^[0-9a-f]{12}$/);
    expect(manifest.totalBytes).toBeGreaterThan(0);
  });

  it("changes version when precached content changes and ignores excluded files", () => {
    const fixture = makeFixture({
      "index.html": "<html>v1</html>",
      "hunts/2026/hunt.json": JSON.stringify({
        year: 2026,
        image: "images/banner.svg",
        spots: {},
      }),
      "hunts/2026/images/banner.svg": "<svg>v1</svg>",
      "pwa/install-mobile.png": "v1",
    });

    const first = buildPrecacheManifest(fixture.dir);

    fixture.writeFile("pwa/install-mobile.png", "v2-different");
    const afterExcludedEdit = buildPrecacheManifest(fixture.dir);
    expect(afterExcludedEdit.version).toBe(first.version);

    fixture.writeFile("hunts/2026/images/banner.svg", "<svg>v2</svg>");
    const afterIncludedEdit = buildPrecacheManifest(fixture.dir);
    expect(afterIncludedEdit.version).not.toBe(first.version);
  });
});

describe("injectPrecacheConfig", () => {
  it("replaces markers with serialized config and fails loudly if markers are missing", () => {
    const template =
      "const PRECACHE_CONFIG = /* __PRECACHE_CONFIG_START__ */ {} /* __PRECACHE_CONFIG_END__ */;";
    const injected = injectPrecacheConfig(template, {
      version: "abcdef123456",
      buildId: "build-42",
      assets: ["index.html"],
    });

    expect(injected).toContain('"version": "abcdef123456"');
    expect(injected).toContain('"buildId": "build-42"');
    expect(injected).toContain('"index.html"');
    expect(() =>
      injectPrecacheConfig("const x = 1;", { version: "a", buildId: "b", assets: [] }),
    ).toThrow(/markers/i);
  });
});
