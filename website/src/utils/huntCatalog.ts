import { resolveAppUrl } from "./appUrl";

const MAX_SPOT_ID = 64;

export interface SpotDefinition {
  name: string;
  hint: string;
  collectedText: string;
  image: string;
  imageAlt: string;
  location?: string;
}

export interface HuntYear {
  year: number;
  title: string;
  description: string;
  image: string;
  imageAlt: string;
  spots: Record<string, SpotDefinition>;
}

export type HuntDiagnosticCode =
  | "unavailable"
  | "invalid-json"
  | "invalid-structure"
  | "folder-year-mismatch"
  | "required-string"
  | "spot-id"
  | "invalid-url";

export interface HuntDiagnostic {
  readonly year: number;
  readonly code: HuntDiagnosticCode;
  readonly message: string;
  readonly path?: string;
}

export interface HuntCatalogSnapshot {
  readonly hunts: Record<number, HuntYear>;
  readonly years: number[];
  readonly diagnostics: HuntDiagnostic[];
}

export interface HuntCatalogOptions {
  years?: readonly number[];
  fetch?: typeof fetch;
  baseUrl?: string;
  buildVersion?: string;
}

export interface HuntCatalog {
  load(): Promise<HuntCatalogSnapshot>;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function appendVersion(url: string, buildVersion?: string): string {
  if (!buildVersion) return url;
  const parsed = new URL(url);
  parsed.searchParams.set("v", buildVersion);
  return parsed.toString();
}

function resolveBaseUrl(baseUrl: string | undefined, year: number): URL {
  if (!baseUrl) return new URL(resolveAppUrl(`hunts/${year}/`));
  const root = baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`;
  return new URL(`hunts/${year}/`, root);
}

function normalizeImage(value: string, baseUrl: URL, buildVersion?: string): string {
  if (/[\s\u0000-\u001f\u007f]/.test(value)) {
    throw new TypeError("invalid URL syntax");
  }
  if (value.startsWith("/")) {
    new URL(value, baseUrl);
    return value;
  }
  try {
    new URL(value);
    return value;
  } catch {
    if (value.includes("://")) throw new TypeError("invalid URL syntax");
  }
  return appendVersion(new URL(value, baseUrl).toString(), buildVersion);
}

function validateHunt(
  value: unknown,
  folderYear: number,
  baseUrl: URL,
  buildVersion?: string,
): { hunt: HuntYear | null; diagnostics: HuntDiagnostic[] } {
  const diagnostics: HuntDiagnostic[] = [];
  const add = (code: HuntDiagnosticCode, message: string, path?: string) => {
    diagnostics.push(path ? { year: folderYear, code, message, path } : { year: folderYear, code, message });
  };
  const reqStr = (rec: Record<string, unknown>, field: string, path = field): string => {
    const v = rec[field];
    if (isNonEmptyString(v)) return v;
    add("required-string", `${path} must be a non-empty string`, path);
    return "";
  };
  const reqImage = (rec: Record<string, unknown>, path = "image"): string => {
    const raw = reqStr(rec, "image", path);
    if (!raw) return "";
    try {
      return normalizeImage(raw, baseUrl, buildVersion);
    } catch {
      add("invalid-url", `${path} is not a valid URL`, path);
      return "";
    }
  };

  if (!isRecord(value)) {
    add("invalid-structure", "hunt.json must contain an object");
    return { hunt: null, diagnostics };
  }

  if (typeof value.year !== "number" || !Number.isSafeInteger(value.year) || value.year < 1) {
    add("invalid-structure", "year must be a positive integer", "year");
  } else if (value.year !== folderYear) {
    add("folder-year-mismatch", `folder year ${folderYear} does not match hunt year ${value.year}`, "year");
  }

  const title = reqStr(value, "title");
  const description = reqStr(value, "description");
  const image = reqImage(value);
  const imageAlt = reqStr(value, "imageAlt");

  if (!isRecord(value.spots)) {
    add("invalid-structure", "spots must be an object", "spots");
    return { hunt: null, diagnostics };
  }

  const spots: Record<string, SpotDefinition> = {};
  for (const [rawId, rawSpot] of Object.entries(value.spots)) {
    const spotPath = `spots.${rawId}`;
    if (!/^[1-9]\d*$/.test(rawId) || Number(rawId) > MAX_SPOT_ID) {
      add("spot-id", `spot id "${rawId}" must be a canonical integer string from 1 to ${MAX_SPOT_ID}`, spotPath);
      continue;
    }
    if (!isRecord(rawSpot)) {
      add("invalid-structure", `spot ${rawId} must be an object`, spotPath);
      continue;
    }

    const before = diagnostics.length;
    const name = reqStr(rawSpot, "name", `${spotPath}.name`);
    const hint = reqStr(rawSpot, "hint", `${spotPath}.hint`);
    const collectedText = reqStr(rawSpot, "collectedText", `${spotPath}.collectedText`);
    const spotImage = reqImage(rawSpot, `${spotPath}.image`);
    const spotImageAlt = reqStr(rawSpot, "imageAlt", `${spotPath}.imageAlt`);

    if (rawSpot.location !== undefined && typeof rawSpot.location !== "string") {
      add("required-string", `${spotPath}.location must be a string`, `${spotPath}.location`);
    }

    if (diagnostics.length === before) {
      spots[rawId] = {
        name,
        hint,
        collectedText,
        image: spotImage,
        imageAlt: spotImageAlt,
        ...(rawSpot.location === undefined ? {} : { location: rawSpot.location as string }),
      };
    }
  }

  if (diagnostics.length > 0) return { hunt: null, diagnostics };
  return {
    hunt: { year: folderYear, title, description, image, imageAlt, spots },
    diagnostics,
  };
}

export function isAllYearsUnavailable(snapshot: HuntCatalogSnapshot): boolean {
  return (
    snapshot.years.length === 0 &&
    snapshot.diagnostics.length > 0 &&
    snapshot.diagnostics.every((item) => item.code === "unavailable")
  );
}

export function createHuntCatalog(options: HuntCatalogOptions = {}): HuntCatalog {
  const discoveredYears =
    options.years ?? (typeof __HUNT_YEARS__ === "undefined" ? [] : __HUNT_YEARS__);
  const years = [...new Set(discoveredYears)]
    .filter((year) => Number.isSafeInteger(year) && year > 0)
    .sort((a, b) => a - b);
  const fetcher = options.fetch ?? fetch;
  const buildVersion =
    options.buildVersion ??
    (typeof __APP_BUILD_ID__ === "undefined" ? undefined : __APP_BUILD_ID__);
  let cached: HuntCatalogSnapshot | null = null;
  let inFlight: Promise<HuntCatalogSnapshot> | null = null;

  const load = (): Promise<HuntCatalogSnapshot> => {
    if (cached) return Promise.resolve(cached);
    if (inFlight) return inFlight;

    const request = Promise.all(
      years.map(async (year) => {
        const baseUrl = resolveBaseUrl(options.baseUrl, year);
        const jsonUrl = appendVersion(new URL("hunt.json", baseUrl).toString(), buildVersion);
        try {
          const response = await fetcher(jsonUrl);
          if (response.ok === false) {
            return {
              hunt: null,
              diagnostics: [{ year, code: "unavailable" as const, message: `hunt ${year} returned HTTP ${response.status || "error"}` }],
            };
          }
          let data: unknown;
          try {
            data = await response.json();
          } catch {
            return {
              hunt: null,
              diagnostics: [{ year, code: "invalid-json" as const, message: `hunt ${year} is not valid JSON` }],
            };
          }
          return validateHunt(data, year, baseUrl, buildVersion);
        } catch {
          return {
            hunt: null,
            diagnostics: [{ year, code: "unavailable" as const, message: `hunt ${year} could not be loaded` }],
          };
        }
      }),
    )
      .then((results) => {
        const hunts: Record<number, HuntYear> = {};
        const validYears: number[] = [];
        const diagnostics: HuntDiagnostic[] = [];
        for (const result of results) {
          diagnostics.push(...result.diagnostics);
          if (result.hunt) {
            hunts[result.hunt.year] = result.hunt;
            validYears.push(result.hunt.year);
          }
        }
        const snapshot: HuntCatalogSnapshot = { hunts, years: validYears, diagnostics };
        if (!isAllYearsUnavailable(snapshot)) cached = snapshot;
        return snapshot;
      })
      .finally(() => {
        inFlight = null;
      });

    inFlight = request;
    return request;
  };

  return { load };
}

const defaultCatalog = createHuntCatalog();

export const loadHuntCatalog = (): Promise<HuntCatalogSnapshot> => defaultCatalog.load();
