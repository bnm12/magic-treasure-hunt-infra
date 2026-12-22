import { describe, expect, it } from "vitest";
import {
  createHuntCatalog,
  type HuntYear,
  type SpotDefinition,
} from "./huntCatalog";

interface NodeFsSubset {
  existsSync(path: URL): boolean;
  readdirSync(
    path: URL,
    options: { withFileTypes: true },
  ): Array<{ name: string; isDirectory(): boolean }>;
  readFileSync(path: URL, encoding: "utf8"): string;
}

function spot(name: string, overrides: Partial<SpotDefinition> = {}): SpotDefinition {
  return {
    name,
    hint: `Hint ${name}`,
    collectedText: `Collected ${name}`,
    image: `images/${name.toLowerCase()}.svg`,
    imageAlt: `${name} image`,
    ...overrides,
  };
}

function hunt(year: number, overrides: Partial<HuntYear> = {}): HuntYear {
  return {
    year,
    title: `Hunt ${year}`,
    description: `Description ${year}`,
    image: "images/banner.svg?theme=night&v=old-build",
    imageAlt: `Banner ${year}`,
    spots: {
      "2": spot("Second", { image: "images/two.svg?size=small" }),
      "1": spot("First", { image: "images/one.svg" }),
    },
    ...overrides,
  };
}

function response(value: unknown, ok = true, status = 200): Response {
  return {
    ok,
    status,
    json: async () => value,
  } as unknown as Response;
}

function fetchFor(
  fixtures: Record<number, unknown>,
  calls: string[] = [],
): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    calls.push(url);
    const year = Number(url.match(/hunts\/(\d{4})\/hunt\.json/)?.[1]);
    return response(fixtures[year]);
  }) as typeof fetch;
}

describe("hunt catalog", () => {
  it("loads valid hunts with canonical ordering and versioned image URLs", async () => {
    const calls: string[] = [];
    const catalog = createHuntCatalog({
      years: [2026, 2025, 2026],
      baseUrl: "https://example.test/app/",
      buildVersion: "build-7",
      fetch: fetchFor({ 2025: hunt(2025), 2026: hunt(2026) }, calls),
    });

    const result = await catalog.load();

    expect(calls).toEqual([
      "https://example.test/app/hunts/2025/hunt.json?v=build-7",
      "https://example.test/app/hunts/2026/hunt.json?v=build-7",
    ]);
    expect(result.years).toEqual([2025, 2026]);
    expect(Object.keys(result.hunts)).toEqual(["2025", "2026"]);
    expect(Object.keys(result.hunts[2025]!.spots)).toEqual(["1", "2"]);
    expect(result.hunts[2025]!.image).toBe(
      "https://example.test/app/hunts/2025/images/banner.svg?theme=night&v=build-7",
    );
    expect(result.hunts[2025]!.spots["2"]!.image).toBe(
      "https://example.test/app/hunts/2025/images/two.svg?size=small&v=build-7",
    );

    const rootRelative = hunt(2025, {
      image: "/shared/banner.svg?theme=night",
      spots: {
        "1": spot("First", { image: "https://cdn.test/one.svg?size=small" }),
      },
    });
    const second = await createHuntCatalog({
      years: [2025],
      baseUrl: "https://example.test/app/",
      buildVersion: "build-7",
      fetch: fetchFor({ 2025: rootRelative }),
    }).load();
    expect(second.hunts[2025]!.image).toBe("/shared/banner.svg?theme=night");
    expect(second.hunts[2025]!.spots["1"]!.image).toBe(
      "https://cdn.test/one.svg?size=small",
    );
  });

  it("retains valid years and reports all diagnostics together for broken hunts", async () => {
    const malformed = hunt(2026, {
      title: "",
      spots: {
        "1": spot("Valid"),
        "01": spot("LeadingZero"),
      },
    });
    const catalog = createHuntCatalog({
      years: [2024, 2025, 2026, 2027, 2028, 2029],
      baseUrl: "https://example.test/",
      fetch: (async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.includes("/2024/")) return response(hunt(2023));
        if (url.includes("/2025/")) return response(undefined, false, 404);
        if (url.includes("/2028/")) throw new Error("offline");
        if (url.includes("/2029/")) return response(undefined);
        if (url.includes("/2027/")) return response(hunt(2027));
        return response(malformed);
      }) as typeof fetch,
    });

    const result = await catalog.load();

    expect(result.years).toEqual([2027]);
    expect(Object.keys(result.hunts)).toEqual(["2027"]);
    expect(result.diagnostics.map((d) => ({ year: d.year, code: d.code, path: d.path }))).toEqual([
      { year: 2024, code: "folder-year-mismatch", path: "year" },
      { year: 2025, code: "unavailable", path: undefined },
      { year: 2026, code: "required-string", path: "title" },
      { year: 2026, code: "spot-id", path: "spots.01" },
      { year: 2028, code: "unavailable", path: undefined },
      { year: 2029, code: "invalid-structure", path: undefined },
    ]);
  });

  it("enforces wand spot ID bounds 1-64 (accepts 1 and 64; rejects 65, 0, and '01')", async () => {
    const validBoundary = hunt(2025, {
      spots: {
        "64": spot("SixtyFour"),
        "1": spot("One"),
      },
    });
    const invalidIds = hunt(2026, {
      spots: {
        "0": spot("Zero"),
        "01": spot("LeadingZero"),
        "65": spot("SixtyFive"),
      },
    });

    const result = await createHuntCatalog({
      years: [2025, 2026],
      baseUrl: "https://example.test/",
      fetch: fetchFor({ 2025: validBoundary, 2026: invalidIds }),
    }).load();

    expect(result.years).toEqual([2025]);
    expect(Object.keys(result.hunts[2025]!.spots)).toEqual(["1", "64"]);
    expect(result.hunts[2026]).toBeUndefined();
    expect(result.diagnostics).toEqual([
      expect.objectContaining({ year: 2026, code: "spot-id", path: "spots.0" }),
      expect.objectContaining({ year: 2026, code: "spot-id", path: "spots.65" }),
      expect.objectContaining({ year: 2026, code: "spot-id", path: "spots.01" }),
    ]);
    for (const diagnostic of result.diagnostics) {
      expect(diagnostic.message).toContain("1 to 64");
    }
  });

  it("rejects malformed JSON and invalid image URLs without probing images", async () => {
    const calls: string[] = [];
    const invalidUrl = await createHuntCatalog({
      years: [2026],
      baseUrl: "https://example.test/",
      fetch: (async (input: RequestInfo | URL) => {
        calls.push(String(input));
        return response(hunt(2026, { image: "https://" }));
      }) as typeof fetch,
    }).load();

    expect(invalidUrl.hunts).toEqual({});
    expect(invalidUrl.diagnostics).toContainEqual({
      year: 2026,
      code: "invalid-url",
      message: "image is not a valid URL",
      path: "image",
    });
    expect(calls).toHaveLength(1);

    const malformedJson = await createHuntCatalog({
      years: [2026],
      baseUrl: "https://example.test/",
      fetch: (async () =>
        ({
          ok: true,
          json: async () => {
            throw new SyntaxError("bad json");
          },
        }) as unknown as Response) as typeof fetch,
    }).load();
    expect(malformedJson.diagnostics).toContainEqual({
      year: 2026,
      code: "invalid-json",
      message: "hunt 2026 is not valid JSON",
    });
  });

  it("deduplicates in-flight loads and caches valid sessions", async () => {
    let calls = 0;
    const catalog = createHuntCatalog({
      years: [2026],
      baseUrl: "https://example.test/",
      fetch: (async () => {
        calls += 1;
        await Promise.resolve();
        return response(hunt(2026));
      }) as typeof fetch,
    });

    const first = catalog.load();
    const second = catalog.load();
    expect(await first).toBe(await second);
    expect(calls).toBe(1);

    await catalog.load();
    expect(calls).toBe(1);
  });

  it("does not cache an all-years-unavailable load so a retry succeeds once back online", async () => {
    let online = false;
    let calls = 0;
    const catalog = createHuntCatalog({
      years: [2025, 2026],
      baseUrl: "https://example.test/",
      fetch: (async (input: RequestInfo | URL) => {
        calls += 1;
        if (!online) throw new Error("offline");
        const year = Number(String(input).match(/hunts\/(\d{4})\/hunt\.json/)?.[1]);
        return response(hunt(year));
      }) as typeof fetch,
    });

    const offlineResult = await catalog.load();
    expect(offlineResult.years).toEqual([]);
    expect(offlineResult.diagnostics.map((d) => d.code)).toEqual([
      "unavailable",
      "unavailable",
    ]);
    expect(calls).toBe(2);

    online = true;
    const recovered = await catalog.load();
    expect(recovered.years).toEqual([2025, 2026]);
    expect(recovered.diagnostics).toEqual([]);
    expect(calls).toBe(4);

    // Subsequent loads use the cached successful snapshot.
    expect(await catalog.load()).toBe(recovered);
    expect(calls).toBe(4);
  });

  it("validates every published hunt.json and confirms all referenced images exist on disk", async () => {
    const fsModule = "node:fs";
    const fs = (await import(/* @vite-ignore */ fsModule)) as NodeFsSubset;
    const huntsUrl = new URL("../../public/hunts/", import.meta.url);
    const years = fs
      .readdirSync(huntsUrl, { withFileTypes: true })
      .filter((entry) => entry.isDirectory() && /^\d{4}$/.test(entry.name))
      .map((entry) => Number(entry.name))
      .sort((a, b) => a - b);

    expect(years.length).toBeGreaterThan(0);

    const rawByYear: Record<number, HuntYear> = {};
    for (const year of years) {
      const jsonUrl = new URL(`${year}/hunt.json`, huntsUrl);
      rawByYear[year] = JSON.parse(fs.readFileSync(jsonUrl, "utf8")) as HuntYear;
    }

    const snapshot = await createHuntCatalog({
      years,
      baseUrl: "https://example.test/",
      buildVersion: "test-build",
      fetch: fetchFor(rawByYear),
    }).load();

    expect(snapshot.diagnostics).toEqual([]);
    expect(snapshot.years).toEqual(years);

    for (const year of years) {
      const yearUrl = new URL(`${year}/`, huntsUrl);
      const raw = rawByYear[year]!;
      const imagePaths = [
        raw.image,
        ...Object.values(raw.spots).map((spotDef) => spotDef.image),
      ];
      for (const imagePath of imagePaths) {
        if (/^(\/|https?:)/.test(imagePath)) continue;
        const cleanPath = imagePath.split(/[?#]/)[0]!;
        expect(
          fs.existsSync(new URL(cleanPath, yearUrl)),
          `${year}/hunt.json references missing image "${imagePath}"`,
        ).toBe(true);
      }
    }
  });
});
