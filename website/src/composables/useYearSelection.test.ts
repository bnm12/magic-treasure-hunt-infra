import { computed, ref, shallowRef } from "vue";
import { describe, expect, it } from "vitest";
import { useYearSelection } from "./useYearSelection";
import type { HuntYear } from "../utils/huntCatalog";

function makeHunt(year: number, spotIds: number[]): HuntYear {
  const spots: HuntYear["spots"] = {};
  for (const id of spotIds) {
    spots[String(id)] = {
      name: `Spot ${id}`,
      hint: "Hint",
      collectedText: "Collected",
      image: `images/${id}.svg`,
      imageAlt: `Spot ${id}`,
    };
  }
  return {
    year,
    title: `Hunt ${year}`,
    description: `Description ${year}`,
    image: "images/banner.svg",
    imageAlt: `Banner ${year}`,
    spots,
  };
}

describe("useYearSelection", () => {
  it("selects newest hunt year plus wand years in catalog and computes progress", () => {
    const collectedSpots = ref<Record<number, number[]>>({
      2024: [1], // not in catalog
      2025: [1, 99], // 99 is not a spot in 2025
    });
    const hunts = shallowRef<Record<number, HuntYear>>({
      2025: makeHunt(2025, [1, 2]),
      2026: makeHunt(2026, [1, 2, 3]),
    });
    const uiYears = computed(() => [2026, 2025]);

    const state = useYearSelection(collectedSpots, hunts, uiYears);

    expect(state.wandYears.value).toEqual([2026, 2025]);
    expect(state.selectedYear.value).toBe(2026);
    expect(state.selectedHunt.value?.year).toBe(2026);
    expect(state.selectedCollectedIds.value).toEqual([]);
    expect(state.archiveYear.value).toBe(2026);
    expect(state.yearProgress.value).toEqual({
      2026: { collected: 0, total: 3 },
      2025: { collected: 1, total: 2 },
    });

    state.selectedYearOverride.value = 2025;
    expect(state.selectedYear.value).toBe(2025);
    expect(state.selectedCollectedIds.value).toEqual(["1", "99"]);

    state.selectedYearOverride.value = 2024;
    expect(state.selectedYear.value).toBe(2026);
  });
});
