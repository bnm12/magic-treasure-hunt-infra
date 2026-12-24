import { getCurrentScope, onScopeDispose, ref, watch } from "vue";
import type { Ref } from "vue";

/** Shows a transient NFC status toast whenever `status` receives a non-empty value. */
export function useNfcToast(status: Ref<string>, durationMs = 3000) {
  const nfcToastVisible = ref(false);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  watch(status, (val) => {
    if (!val) return;
    nfcToastVisible.value = true;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      nfcToastVisible.value = false;
    }, durationMs);
  });

  function dismissToast() {
    clearTimeout(toastTimer);
    nfcToastVisible.value = false;
  }

  if (getCurrentScope()) {
    onScopeDispose(() => {
      clearTimeout(toastTimer);
    });
  }

  return { nfcToastVisible, dismissToast };
}
