import { computed, onMounted, ref, shallowRef } from "vue";
import type { ComputedRef, Ref } from "vue";
import {
  isAllYearsUnavailable,
  loadHuntCatalog,
  type HuntDiagnostic,
  type HuntYear,
} from "../utils/huntCatalog";

export interface HuntCatalogError {
  code: "load-failed";
  message: string;
  cause?: unknown;
}

export interface HuntDataState {
  hunts: Ref<Record<number, HuntYear>>;
  catalogYears: ComputedRef<number[]>;
  uiYears: ComputedRef<number[]>;
  availableSpotIdsByYear: ComputedRef<Record<number, number[]>>;
  isLoading: Ref<boolean>;
  diagnostics: Ref<HuntDiagnostic[]>;
  error: Ref<HuntCatalogError | null>;
}

const hunts = shallowRef<Record<number, HuntYear>>({});
const catalogYearsState = shallowRef<number[]>([]);
const isLoading = ref(true);
const diagnostics = shallowRef<HuntDiagnostic[]>([]);
const error = shallowRef<HuntCatalogError | null>(null);

const catalogYears = computed<number[]>(() => catalogYearsState.value);
const uiYears = computed<number[]>(() => [...catalogYearsState.value].reverse());
const availableSpotIdsByYear = computed<Record<number, number[]>>(() =>
  Object.fromEntries(
    Object.entries(hunts.value).map(([year, hunt]) => [
      Number(year),
      Object.keys(hunt.spots).map(Number),
    ]),
  ),
);

let loaded = false;
let loadPromise: Promise<void> | null = null;

async function loadSharedHuntData(): Promise<void> {
  if (loaded) return;
  if (loadPromise) return loadPromise;

  isLoading.value = true;
  error.value = null;
  loadPromise = loadHuntCatalog()
    .then((snapshot) => {
      hunts.value = snapshot.hunts;
      catalogYearsState.value = snapshot.years;
      diagnostics.value = snapshot.diagnostics;
      if (!isAllYearsUnavailable(snapshot)) {
        loaded = true;
      }
    })
    .catch((cause) => {
      error.value = {
        code: "load-failed",
        message: cause instanceof Error ? cause.message : String(cause),
        cause,
      };
    })
    .finally(() => {
      isLoading.value = false;
      loadPromise = null;
    });

  return loadPromise;
}

export function useHuntData(): HuntDataState {
  onMounted(() => {
    void loadSharedHuntData();
  });

  return {
    hunts,
    catalogYears,
    uiYears,
    availableSpotIdsByYear,
    isLoading,
    diagnostics,
    error,
  };
}
