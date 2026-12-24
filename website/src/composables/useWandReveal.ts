import { getCurrentScope, onScopeDispose, ref, watch } from "vue";
import type { Ref } from "vue";

export interface WandRevealState {
  scanRevealActive: Ref<boolean>;
  showScannedView: Ref<boolean>;
}

/** Length of the scan circle's answer. Ends just before the circle in MagicScanCircle.vue is gone. */
export const WAND_REVEAL_MS = 1320;

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
}

/**
 * Plays the wand-scan reveal, then shows the scanned view.
 *
 * The reveal plays whenever `wandContents` changes to a new value, so every
 * child at a shared scanning station gets it. Reading the same contents again
 * changes nothing, and nothing is remembered beyond what is on screen. Under
 * `prefers-reduced-motion: reduce` the scanned view is shown immediately.
 *
 * @param wandContents - Text that differs when the wand's contents differ, or
 * `null` when no wand has been read.
 */
export function useWandReveal(
  wandContents: Ref<string | null>,
): WandRevealState {
  const scanRevealActive = ref(false);
  const showScannedView = ref(false);
  let revealTimer: ReturnType<typeof setTimeout> | undefined;

  watch(wandContents, (contents) => {
    clearTimeout(revealTimer);

    if (contents === null) {
      scanRevealActive.value = false;
      showScannedView.value = false;
      return;
    }

    if (prefersReducedMotion()) {
      scanRevealActive.value = false;
      showScannedView.value = true;
      return;
    }

    scanRevealActive.value = true;
    showScannedView.value = false;
    revealTimer = setTimeout(() => {
      scanRevealActive.value = false;
      showScannedView.value = true;
    }, WAND_REVEAL_MS);
  });

  if (getCurrentScope()) {
    onScopeDispose(() => {
      clearTimeout(revealTimer);
    });
  }

  return { scanRevealActive, showScannedView };
}
