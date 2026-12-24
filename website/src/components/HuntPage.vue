<template>
  <div>
    <WandInfo
      v-if="showScannedView"
      :metadata="wandMetadata"
      :circle="answeredCircle"
    />

    <template v-if="showScannedView && wandYears.length > 0">
      <YearSelector
        v-if="wandYears.length > 1"
        :class="{ 'after-name': answeredCircle }"
        :model-value="selectedYear"
        @update:model-value="emit('update:selectedYear', $event)"
        :years="wandYears"
        :progress="yearProgress"
      />
      <HuntView
        v-if="selectedHunt"
        :class="{ 'after-name': answeredCircle }"
        :hunt="selectedHunt"
        :collected-ids="selectedCollectedIds"
        :show-year="wandYears.length === 1"
      />
    </template>

    <div v-else class="empty-state">
      <MagicScanCircle
        v-if="!showScannedView"
        ref="scanCircleRef"
        :activated="scanRevealActive"
        :name="scanRevealActive ? wandMetadata?.name : undefined"
      >
        <IconSeeking class="scan-circle__icon" aria-hidden="true" />
      </MagicScanCircle>
      <IconSeeking v-else class="empty-icon" aria-hidden="true" />
      <p>
        {{
          showScannedView
            ? t('hunt.empty_no_data')
            : scanRevealActive
              ? t('hunt.empty_responding')
              : isScanning
                ? t('hunt.empty_scanning')
                : t('hunt.empty_preparing')
        }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import { shallowRef, useTemplateRef, watch } from "vue";
import { useI18n } from "vue-i18n";
import WandInfo from "./WandInfo.vue";
import YearSelector from "./YearSelector.vue";
import HuntView from "./HuntView.vue";
import MagicScanCircle from "./MagicScanCircle.vue";
import IconSeeking from "./icons/IconSeeking.vue";
import { loadOwnerNameFont } from "../composables/useOwnerName";
import type { HuntYear } from "../utils/huntCatalog";
import type { CircleSnapshot } from "../utils/runeFlight";

const { t } = useI18n();

const props = defineProps<{
  isScanning: boolean;
  showScannedView: boolean;
  scanRevealActive: boolean;
  wandMetadata: { name: string; creationYear: number } | null;
  wandYears: number[];
  selectedYear: number;
  selectedHunt: HuntYear | null;
  selectedCollectedIds: string[];
  yearProgress: Record<number, { collected: number; total: number }>;
}>();

const emit = defineEmits<{
  "update:selectedYear": [year: number];
}>();

const scanCircle = useTemplateRef("scanCircleRef");
/** The circle as it was when the wand card took over, if it had answered. */
const answeredCircle = shallowRef<CircleSnapshot | null>(null);

watch(
  () => props.scanRevealActive,
  (active) => {
    if (active && props.wandMetadata) {
      void loadOwnerNameFont(props.wandMetadata.name);
    }
    // Runs before the page is redrawn, while the circle is still there.
    answeredCircle.value =
      !active && props.showScannedView
        ? (scanCircle.value?.snapshot() ?? null)
        : null;
  },
);
</script>

<style scoped>
.after-name {
  animation: after-name 700ms ease-out 900ms both;
}

@keyframes after-name {
  from {
    opacity: 0;
  }
}

.empty-state {
  text-align: center;
  padding: 3rem 2rem;
  color: var(--text);
  position: relative;
  min-height: 50vh;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 1.25rem;
}

.empty-icon {
  font-size: 3rem;
  color: var(--accent);
  display: block;
  margin-bottom: 1rem;
  animation: float 3s ease-in-out infinite;
  filter: drop-shadow(0 0 3px rgba(var(--bg-rgb), 0.9))
    drop-shadow(0 0 8px rgba(var(--accent-rgb), 0.25));
  position: relative;
  z-index: 2;
}

.empty-state p {
  position: relative;
  z-index: 1;
  max-width: 34ch;
}
</style>
