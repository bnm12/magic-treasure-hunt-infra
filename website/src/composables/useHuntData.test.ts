import { createRenderer, defineComponent, h, isReactive } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HuntCatalogSnapshot, HuntYear } from "../utils/huntCatalog";
import { isAllYearsUnavailable } from "../utils/huntCatalog";

const noop = () => {};
const { createApp } = createRenderer<unknown, unknown>({
  patchProp: noop,
  insert: noop,
  remove: noop,
  createElement: () => ({}),
  createText: () => ({}),
  createComment: () => ({}),
  setText: noop,
  setElementText: noop,
  parentNode: () => null,
  nextSibling: () => null,
});

function sampleHunt(year: number, spotIds: number[]): HuntYear {
  const spots: HuntYear["spots"] = {};
  for (const id of spotIds) {
    spots[String(id)] = {
      name: `Spot ${id}`,
      hint: "Hint",
      collectedText: "Collected",
      image: `https://example.test/hunts/${year}/images/${id}.svg?v=1`,
      imageAlt: `Spot ${id}`,
    };
  }
  return {
    year,
    title: `Hunt ${year}`,
    description: `Desc ${year}`,
    image: `https://example.test/hunts/${year}/images/banner.svg?v=1`,
    imageAlt: `Banner ${year}`,
    spots,
  };
}

function mountComposable<T>(useFn: () => T): { result: T; unmount: () => void } {
  let result!: T;
  const app = createApp(
    defineComponent({
      setup() {
        result = useFn();
        return () => h("div");
      },
    }),
  );
  app.mount({});
  return { result, unmount: () => app.unmount() };
}

afterEach(() => {
  vi.resetModules();
  vi.restoreAllMocks();
});

describe("useHuntData", () => {
  it("derives spot IDs and newest-first years from the snapshot without deep reactivity", async () => {
    const loadHuntCatalog = vi.fn<() => Promise<HuntCatalogSnapshot>>(async () => ({
      hunts: {
        2025: sampleHunt(2025, [1, 3]),
        2026: sampleHunt(2026, [2, 10, 1]),
      },
      years: [2025, 2026],
      diagnostics: [],
    }));

    vi.doMock("../utils/huntCatalog", () => ({
      isAllYearsUnavailable,
      loadHuntCatalog,
    }));

    const { useHuntData } = await import("./useHuntData");
    const first = mountComposable(useHuntData);
    await vi.waitFor(() => expect(first.result.isLoading.value).toBe(false));

    expect(first.result.catalogYears.value).toEqual([2025, 2026]);
    expect(first.result.uiYears.value).toEqual([2026, 2025]);
    expect(first.result.availableSpotIdsByYear.value).toEqual({
      2025: [1, 3],
      2026: [1, 2, 10],
    });
    expect(first.result.error.value).toBeNull();
    expect(isReactive(first.result.hunts.value)).toBe(false);
    expect(isReactive(first.result.hunts.value[2026])).toBe(false);
    expect(loadHuntCatalog).toHaveBeenCalledTimes(1);

    // A second mount reuses the already-loaded session state.
    const second = mountComposable(useHuntData);
    await Promise.resolve();
    expect(loadHuntCatalog).toHaveBeenCalledTimes(1);

    first.unmount();
    second.unmount();
  });

  it("retries on a later mount after a rejected load", async () => {
    const loadHuntCatalog = vi
      .fn<() => Promise<HuntCatalogSnapshot>>()
      .mockRejectedValueOnce(new Error("network down"))
      .mockResolvedValueOnce({
        hunts: { 2026: sampleHunt(2026, [1]) },
        years: [2026],
        diagnostics: [],
      });

    vi.doMock("../utils/huntCatalog", () => ({
      isAllYearsUnavailable,
      loadHuntCatalog,
    }));

    const { useHuntData } = await import("./useHuntData");
    const first = mountComposable(useHuntData);
    await vi.waitFor(() => expect(first.result.isLoading.value).toBe(false));

    expect(first.result.error.value?.code).toBe("load-failed");
    expect(first.result.error.value?.message).toBe("network down");
    expect(first.result.uiYears.value).toEqual([]);

    const second = mountComposable(useHuntData);
    await vi.waitFor(() => expect(second.result.uiYears.value).toEqual([2026]));

    expect(second.result.error.value).toBeNull();
    expect(second.result.availableSpotIdsByYear.value).toEqual({ 2026: [1] });
    expect(loadHuntCatalog).toHaveBeenCalledTimes(2);

    first.unmount();
    second.unmount();
  });

  it("retries on a later mount after an all-years-unavailable snapshot", async () => {
    const loadHuntCatalog = vi
      .fn<() => Promise<HuntCatalogSnapshot>>()
      .mockResolvedValueOnce({
        hunts: {},
        years: [],
        diagnostics: [
          { year: 2025, code: "unavailable", message: "offline" },
          { year: 2026, code: "unavailable", message: "offline" },
        ],
      })
      .mockResolvedValueOnce({
        hunts: { 2026: sampleHunt(2026, [1, 2]) },
        years: [2026],
        diagnostics: [],
      });

    vi.doMock("../utils/huntCatalog", () => ({
      isAllYearsUnavailable,
      loadHuntCatalog,
    }));

    const { useHuntData } = await import("./useHuntData");
    const first = mountComposable(useHuntData);
    await vi.waitFor(() => expect(first.result.isLoading.value).toBe(false));

    expect(first.result.uiYears.value).toEqual([]);
    expect(first.result.diagnostics.value).toHaveLength(2);

    const second = mountComposable(useHuntData);
    await vi.waitFor(() => expect(second.result.uiYears.value).toEqual([2026]));

    expect(second.result.diagnostics.value).toEqual([]);
    expect(second.result.availableSpotIdsByYear.value).toEqual({ 2026: [1, 2] });
    expect(loadHuntCatalog).toHaveBeenCalledTimes(2);

    first.unmount();
    second.unmount();
  });
});
