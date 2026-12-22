import { ref, computed, onMounted, onBeforeUnmount, type ComputedRef } from "vue";
import { resolveAppUrl } from "../utils/appUrl";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
}

export interface PwaState {
  canInstall: ComputedRef<boolean>;
  promptInstall: () => Promise<void>;
}

export function registerServiceWorker(): void {
  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) return;

  const register = () => {
    navigator.serviceWorker
      .register(resolveAppUrl("sw.js"), {
        scope: resolveAppUrl(""),
        updateViaCache: "none",
      })
      .catch((error: unknown) => {
        console.error("Service worker registration failed:", error);
      });
  };

  if (document.readyState === "complete") {
    register();
  } else {
    window.addEventListener("load", register, { once: true });
  }
}

export function usePwa(): PwaState {
  const deferredInstallPrompt = ref<BeforeInstallPromptEvent | null>(null);
  const isStandalone = ref(false);

  function detectStandaloneMode() {
    const navigatorWithStandalone = window.navigator as Navigator & {
      standalone?: boolean;
    };
    isStandalone.value =
      window.matchMedia("(display-mode: standalone)").matches ||
      navigatorWithStandalone.standalone === true;
  }

  function handleBeforeInstallPrompt(event: Event) {
    const installEvent = event as BeforeInstallPromptEvent;
    installEvent.preventDefault();
    deferredInstallPrompt.value = installEvent;
  }

  function handleAppInstalled() {
    deferredInstallPrompt.value = null;
    detectStandaloneMode();
  }

  async function promptInstall(): Promise<void> {
    if (!deferredInstallPrompt.value) return;

    await deferredInstallPrompt.value.prompt();
    const choice = await deferredInstallPrompt.value.userChoice;

    if (choice.outcome !== "accepted") return;

    deferredInstallPrompt.value = null;
    detectStandaloneMode();
  }

  onMounted(() => {
    detectStandaloneMode();
    window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.addEventListener("appinstalled", handleAppInstalled);
  });

  onBeforeUnmount(() => {
    window.removeEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
    window.removeEventListener("appinstalled", handleAppInstalled);
  });

  const canInstall = computed(
    () => deferredInstallPrompt.value !== null && !isStandalone.value,
  );

  return { canInstall, promptInstall };
}
