import { ref, computed, watch } from "vue";
import type { Ref, ComputedRef } from "vue";
import type { HuntYear } from "../utils/huntCatalog";

export interface YearSelectionState {
  wandYears: ComputedRef<number[]>;
  selectedYear: ComputedRef<number>;
  selectedYearOverride: Ref<number>;
  selectedHunt: ComputedRef<HuntYear | null>;
  selectedCollectedIds: ComputedRef<string[]>;
  archiveYear: Ref<number>;
  archiveHunt: ComputedRef<HuntYear | null>;
  archiveCollectedIds: ComputedRef<string[]>;
  yearProgress: ComputedRef<Record<number, { collected: number; total: number }>>;
}

export function useYearSelection(
  collectedSpots: Ref<Record<number, number[]>>,
  hunts: Ref<Record<number, HuntYear>>,
  uiYears: ComputedRef<number[]>,
): YearSelectionState {
  // Years on the wand that have hunt data, plus always the latest available year.
  const wandYears = computed<number[]>(() =>
    uiYears.value.filter((year, index) => index === 0 || year in collectedSpots.value),
  );

  // User's explicit year choice (0 means no explicit choice).
  const selectedYearOverride = ref<number>(0);

  const selectedYear = computed<number>(() =>
    selectedYearOverride.value > 0 && wandYears.value.includes(selectedYearOverride.value)
      ? selectedYearOverride.value
      : (wandYears.value[0] ?? 0),
  );

  const selectedHunt = computed<HuntYear | null>(() => hunts.value[selectedYear.value] ?? null);
  const selectedCollectedIds = computed<string[]>(() =>
    (collectedSpots.value[selectedYear.value] ?? []).map(String),
  );

  // Defaults to most recent year when hunt data first loads.
  const archiveYear = ref<number>(0);
  watch(
    uiYears,
    (years) => {
      if (years.length > 0 && archiveYear.value === 0) archiveYear.value = years[0];
    },
    { immediate: true },
  );

  const archiveHunt = computed<HuntYear | null>(() => hunts.value[archiveYear.value] ?? null);
  const archiveCollectedIds = computed<string[]>(() =>
    (collectedSpots.value[archiveYear.value] ?? []).map(String),
  );

  const yearProgress = computed<Record<number, { collected: number; total: number }>>(() => {
    const result: Record<number, { collected: number; total: number }> = {};
    for (const year of uiYears.value) {
      const spots = hunts.value[year]?.spots;
      let collected = 0;
      if (spots) {
        for (const id of collectedSpots.value[year] ?? []) {
          if (String(id) in spots) collected += 1;
        }
      }
      result[year] = { collected, total: spots ? Object.keys(spots).length : 0 };
    }
    return result;
  });

  return {
    wandYears,
    selectedYear,
    selectedYearOverride,
    selectedHunt,
    selectedCollectedIds,
    archiveYear,
    archiveHunt,
    archiveCollectedIds,
    yearProgress,
  };
}
