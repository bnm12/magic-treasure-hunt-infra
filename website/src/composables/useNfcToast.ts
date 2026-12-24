import { getCurrentScope, onScopeDispose, ref, watch } from "vue";
import type { Ref } from "vue";

/** Shows a transient NFC status toast whenever `status` receives a non-empty value, and hides it when `status` is cleared. */
export function useNfcToast(status: Ref<string>, durationMs = 3000) {
  const nfcToastVisible = ref(false);
  let toastTimer: ReturnType<typeof setTimeout> | undefined;

  watch(status, (val) => {
    if (!val) {
      dismissToast();
      return;
    }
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
