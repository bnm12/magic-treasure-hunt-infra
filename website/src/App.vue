<template>
  <div id="app">
    <MagicBackground />

    <div class="page-content">
      <div
        v-if="nfcCompatMessage"
        class="nfc-banner"
        role="alert"
      >
        <span class="nfc-banner__text">{{ nfcCompatMessage }}</span>
      </div>

      <div
        v-if="catalogWarningVisible"
        class="catalog-warning"
        role="status"
      >
        {{ t("catalog.warning") }}
      </div>

      <Transition name="page-fade" mode="out-in">
        <PageLayout
          v-if="currentPage === 'hunt'"
          key="hunt"
          :hero-icon="IconSeeking"
          hero-brand
          :hero-quiet="scanRevealActive || showScannedView"
          :hero-eyebrow="t('hunt.eyebrow')"
          :hero-title="t('hunt.title')"
          :hero-copy="t('hunt.copy')"
          :hero-show-indicator="!isScanning"
          :hero-indicator-label="t('nfc.indicator_inactive')"
        >
          <HuntPage
            :is-scanning="isScanning"
            :show-scanned-view="showScannedView"
            :scan-reveal-active="scanRevealActive"
            :wand-metadata="wandMetadata"
            :wand-years="wandYears"
            :selected-year="selectedYear"
            :selected-hunt="selectedHunt"
            :selected-collected-ids="selectedCollectedIds"
            :year-progress="yearProgress"
            @update:selected-year="selectedYearOverride = $event"
          />
        </PageLayout>

        <PageLayout
          v-else-if="currentPage === 'archive'"
          key="archive"
          :hero-icon="IconArchive"
          :hero-eyebrow="t('archive.eyebrow')"
          :hero-title="t('archive.title')"
          :hero-copy="t('archive.copy')"
          :hero-no-spin="true"
          :hero-compact="true"
        >
          <ArchivePage
            :ui-years="uiYears"
            :is-loading="isLoading"
            :archive-year="archiveYear"
            :archive-hunt="archiveHunt"
            :archive-collected-ids="archiveCollectedIds"
            :year-progress="yearProgress"
            @update:archive-year="archiveYear = $event"
          />
        </PageLayout>

        <PageLayout
          v-else-if="currentPage === 'toybox'"
          key="toybox"
          :hero-icon="IconToybox"
          :hero-eyebrow="t('toybox.eyebrow')"
          :hero-title="t('toybox.title')"
          :hero-copy="t('toybox.copy')"
          :hero-compact="true"
        >
          <ToyboxPanel
            :is-writing="isWriting"
            :show-install-action="canInstallPwa"
            @write="handleToyboxWrite"
            @install="promptInstall"
          />
        </PageLayout>
      </Transition>
    </div>

    <NfcToast
      :visible="nfcToastVisible"
      :is-writing="isWriting"
      :status="status"
    />

    <BottomNav v-model="currentPage" :tabs="navTabs" />

    <NfcConsentOverlay
      :visible="showNfcConsent"
      @consent="handleNfcConsent"
      @skip="showNfcConsent = false"
    />
  </div>
</template>

<script setup lang="ts">
import { ref, computed, onMounted, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useNfc } from "./composables/useNfc";
import { useNfcToast } from "./composables/useNfcToast";
import { useRouter } from "./composables/useRouter";
import { useWandReveal } from "./composables/useWandReveal";
import { useHuntData } from "./composables/useHuntData";
import { useYearSelection } from "./composables/useYearSelection";
import { usePwa } from "./composables/usePwa";
import MagicBackground from "./components/MagicBackground.vue";
import PageLayout from "./components/PageLayout.vue";
import NfcToast from "./components/NfcToast.vue";
import BottomNav from "./components/BottomNav.vue";
import ToyboxPanel from "./components/ToyboxPanel.vue";
import IconHuntMap from "./components/icons/IconHuntMap.vue";
import IconArchive from "./components/icons/IconArchive.vue";
import IconSeeking from "./components/icons/IconSeeking.vue";
import IconToybox from "./components/icons/IconToybox.vue";
import type { NavTab } from "./components/BottomNav.vue";
import type { ToyRecordWriteRequest } from "./utils/toyboxRecord1";

import NfcConsentOverlay from "./components/NfcConsentOverlay.vue";
import HuntPage from "./components/HuntPage.vue";
import ArchivePage from "./components/ArchivePage.vue";

const { t } = useI18n();

const {
  isScanning,
  isWriting,
  status,
  nfcCompatMessage,
  collectedSpots,
  wandMetadata,
  nfcSupported,
  beginScanning,
  writeRecord1,
} = useNfc();

const { canInstall: canInstallPwa, promptInstall } = usePwa();

const showNfcConsent = ref(false);

// Routing
const { currentPage } = useRouter(["hunt", "archive", "toybox"]);

// Hunt data
const {
  hunts,
  uiYears,
  isLoading,
  diagnostics,
  error: catalogError,
} = useHuntData();

const catalogWarningVisible = computed(
  () =>
    !isLoading.value &&
    (diagnostics.value.length > 0 || catalogError.value !== null),
);

// Wand reveal animation
const wandContents = computed(() =>
  wandMetadata.value !== null || Object.keys(collectedSpots.value).length > 0
    ? JSON.stringify([wandMetadata.value, collectedSpots.value])
    : null,
);
const { scanRevealActive, showScannedView } = useWandReveal(wandContents);

// Year selection
const {
  wandYears,
  selectedYear,
  selectedYearOverride,
  selectedHunt,
  selectedCollectedIds,
  archiveYear,
  archiveHunt,
  archiveCollectedIds,
  yearProgress,
} = useYearSelection(collectedSpots, hunts, uiYears);

const navTabs = computed<NavTab[]>(() => [
  { id: "hunt", label: t("nav.hunt"), icon: IconHuntMap },
  { id: "archive", label: t("nav.archive"), icon: IconArchive },
  { id: "toybox", label: t("nav.toybox"), icon: IconToybox },
]);

const { nfcToastVisible, dismissToast } = useNfcToast(status);

// On the hunt page the circle or the nameplate already shows that the wand was read.
watch([scanRevealActive, showScannedView], ([revealing, shown]) => {
  if ((revealing || shown) && currentPage.value === "hunt") dismissToast();
});

function handleToyboxWrite(request: ToyRecordWriteRequest) {
  void writeRecord1(request);
}

async function handleNfcConsent() {
  showNfcConsent.value = false;
  const result = await beginScanning();
  if (result === "needs-gesture") {
    // Browser denied again — user probably dismissed the system prompt
    nfcCompatMessage.value = t("nfc.permission_denied");
  }
}

onMounted(async () => {
  if (!nfcSupported()) {
    nfcCompatMessage.value = t("nfc.not_supported");
  } else {
    // Try to start scanning silently only in main app
    const result = await beginScanning();
    if (result === "needs-gesture") {
      showNfcConsent.value = true;
    }
  }
});
</script>

<style scoped>
.catalog-warning {
  margin: 0 auto 0.75rem;
  max-width: 680px;
  padding: 0.6rem 1rem;
  color: var(--warning);
  background: rgba(251, 191, 36, 0.1);
  border-bottom: 1px solid rgba(251, 191, 36, 0.3);
  text-align: center;
  font-size: 0.8rem;
}
</style>
