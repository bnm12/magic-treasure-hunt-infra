import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { effectScope, nextTick, ref } from "vue";
import en from "../locales/en.json";
import da from "../locales/da.json";
import {
  computeFittedFontSizeRem,
  MAX_OWNER_NAME_BYTES,
  ownerNameByteLength,
  ownerNamePreset,
  validateOwnerName,
} from "./useOwnerName";
import { useNfcToast } from "./useNfcToast";
import { useWandReveal, WAND_REVEAL_MS } from "./useWandReveal";

function flattenKeys(obj: Record<string, unknown>, prefix = ""): string[] {
  return Object.entries(obj)
    .flatMap(([key, value]) => {
      const path = prefix ? `${prefix}.${key}` : key;
      if (value && typeof value === "object" && !Array.isArray(value)) {
        return flattenKeys(value as Record<string, unknown>, path);
      }
      return [path];
    })
    .sort();
}

describe("owner name UTF-8 byte validation", () => {
  it("rejects empty and whitespace-only names", () => {
    expect(validateOwnerName("")).toEqual({
      ok: false,
      reason: "required",
      bytes: 0,
    });
    expect(validateOwnerName("   ")).toEqual({
      ok: false,
      reason: "required",
      bytes: 0,
    });
  });

  it("allows up to 127 ASCII bytes and rejects 128 ASCII bytes", () => {
    const exact = "a".repeat(MAX_OWNER_NAME_BYTES);
    expect(validateOwnerName(exact)).toEqual({
      ok: true,
      trimmed: exact,
      bytes: 127,
    });
    expect(validateOwnerName(`${exact}b`)).toEqual({
      ok: false,
      reason: "too-long",
      bytes: 128,
    });
  });

  it("validates Danish multi-byte letters (æ, ø, å) by UTF-8 bytes rather than characters", () => {
    // Each Danish letter æ/ø/å encodes to 2 UTF-8 bytes (23 chars + 6 Danish letters = 29 bytes).
    expect(ownerNameByteLength("Søren Ærø-Østergård Åge")).toBe(29);

    const sixtyThree = "ø".repeat(63);
    expect(validateOwnerName(sixtyThree)).toEqual({
      ok: true,
      trimmed: sixtyThree,
      bytes: 126,
    });

    const exact127 = `${sixtyThree}a`;
    expect(validateOwnerName(exact127)).toEqual({
      ok: true,
      trimmed: exact127,
      bytes: 127,
    });

    // 64 characters is well under 127 characters, but 128 UTF-8 bytes.
    const sixtyFour = "ø".repeat(64);
    expect(sixtyFour.length).toBe(64);
    expect(validateOwnerName(sixtyFour)).toEqual({
      ok: false,
      reason: "too-long",
      bytes: 128,
    });
  });

  it("validates 4-byte emoji by UTF-8 bytes", () => {
    expect(validateOwnerName("🪄".repeat(31))).toMatchObject({
      ok: true,
      bytes: 124,
    });
    expect(validateOwnerName("🪄".repeat(32))).toEqual({
      ok: false,
      reason: "too-long",
      bytes: 128,
    });
  });

  it("trims surrounding whitespace before counting bytes", () => {
    const exact = "a".repeat(127);
    expect(validateOwnerName(`  ${exact}  `)).toEqual({
      ok: true,
      trimmed: exact,
      bytes: 127,
    });
  });
});

describe("WandInfo single-pass font sizing", () => {
  it("clamps short names to the preset maximum", () => {
    const preset = ownerNamePreset("Bo".length);
    const size = computeFittedFontSizeRem({
      measuredSizeRem: 4.5,
      availableWidth: 295,
      renderedWidth: 52,
      minRem: preset.min,
      maxRem: preset.max,
    });
    expect(size).toBe(preset.max);
  });

  it("scales Danish æøå and long names to fit within the container width", () => {
    const danish = "Søren Ærø-Østergård Åge";
    const preset = ownerNamePreset(danish.length);
    const size = computeFittedFontSizeRem({
      measuredSizeRem: 4.5,
      availableWidth: 295,
      renderedWidth: 540,
      minRem: preset.min,
      maxRem: preset.max,
    });
    expect(size).toBe(2.45);
    expect(size).toBeGreaterThanOrEqual(preset.min);
    expect(size).toBeLessThanOrEqual(preset.max);
  });

  it("clamps very long names to the preset minimum", () => {
    const longName = "Bartholomew Alexandersen Maximillian";
    const preset = ownerNamePreset(longName.length);
    const size = computeFittedFontSizeRem({
      measuredSizeRem: 4.5,
      availableWidth: 200,
      renderedWidth: 900,
      minRem: preset.min,
      maxRem: preset.max,
    });
    expect(size).toBe(preset.min);
  });

  it("returns minRem when layout measurements are zero", () => {
    expect(
      computeFittedFontSizeRem({
        measuredSizeRem: 4.5,
        availableWidth: 0,
        renderedWidth: 100,
        minRem: 2.1,
        maxRem: 7,
      }),
    ).toBe(2.1);
  });
});

describe("locale key parity and document lang", () => {
  it("keeps identical key sets in en.json and da.json", () => {
    expect(flattenKeys(da)).toEqual(flattenKeys(en));
  });

  it("updates document.documentElement.lang on init and locale change", async () => {
    const doc = { documentElement: { lang: "en" } };
    const storage = new Map<string, string>([["tryllestav-locale", "da"]]);
    vi.stubGlobal("document", doc);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    vi.stubGlobal("navigator", { language: "en-US" });
    vi.resetModules();

    await import("../i18n");
    expect(doc.documentElement.lang).toBe("da");

    const { useLocale } = await import("./useLocale");
    useLocale().setLocale("en");
    expect(doc.documentElement.lang).toBe("en");
    useLocale().setLocale("da");
    expect(doc.documentElement.lang).toBe("da");

    vi.unstubAllGlobals();
  });
});

describe("useNfcToast", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows on status change and hides after timeout", async () => {
    const scope = effectScope();
    const status = ref("");
    const { nfcToastVisible } = scope.run(() => useNfcToast(status, 3000))!;

    expect(nfcToastVisible.value).toBe(false);
    status.value = "Wand detected!";
    await nextTick();
    expect(nfcToastVisible.value).toBe(true);

    vi.advanceTimersByTime(2999);
    expect(nfcToastVisible.value).toBe(true);
    vi.advanceTimersByTime(1);
    expect(nfcToastVisible.value).toBe(false);
    scope.stop();
  });
});

describe("useWandReveal", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("completes the reveal under normal motion", async () => {
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: false }),
    });
    const scope = effectScope();
    const wand = ref<string | null>(null);
    const { scanRevealActive, showScannedView } = scope.run(() =>
      useWandReveal(wand),
    )!;

    wand.value = "Astrid";
    await nextTick();
    expect(scanRevealActive.value).toBe(true);
    expect(showScannedView.value).toBe(false);

    vi.advanceTimersByTime(WAND_REVEAL_MS);
    expect(scanRevealActive.value).toBe(false);
    expect(showScannedView.value).toBe(true);
    scope.stop();
  });

  it("plays again for a different wand but not for the same contents", async () => {
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: false }),
    });
    const scope = effectScope();
    const wand = ref<string | null>("Astrid");
    const { scanRevealActive, showScannedView } = scope.run(() =>
      useWandReveal(wand),
    )!;

    wand.value = "Bo";
    await nextTick();
    vi.advanceTimersByTime(WAND_REVEAL_MS);
    expect(showScannedView.value).toBe(true);

    wand.value = "Bo";
    await nextTick();
    expect(scanRevealActive.value).toBe(false);

    wand.value = "Astrid";
    await nextTick();
    expect(scanRevealActive.value).toBe(true);
    expect(showScannedView.value).toBe(false);
    scope.stop();
  });

  it("finishes immediately under prefers-reduced-motion: reduce", async () => {
    vi.stubGlobal("window", {
      matchMedia: () => ({ matches: true }),
    });
    const scope = effectScope();
    const wand = ref<string | null>(null);
    const { scanRevealActive, showScannedView } = scope.run(() =>
      useWandReveal(wand),
    )!;

    wand.value = "Astrid";
    await nextTick();
    expect(scanRevealActive.value).toBe(false);
    expect(showScannedView.value).toBe(true);
    scope.stop();
  });
});
