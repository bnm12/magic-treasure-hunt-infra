<template>
  <div class="repair-content glass-card">
    <p v-if="!read" class="note">{{ t("repair_page.instructions") }}</p>
    <button
      type="button"
      class="counter wide-btn"
      :disabled="isWriting || !nfcSupported()"
      @click="handleRead"
    >
      {{ read ? t("repair_page.read_again") : t("repair_page.read") }}
    </button>

    <p v-if="status && !nfcCompatMessage" class="nfc-status" role="status">
      {{ status }}
    </p>

    <form v-if="read" @submit.prevent="handleSave">
      <p v-if="needsAttention" class="warning" role="alert">
        {{ t("repair_page.damaged") }}
      </p>

      <div class="form-group">
        <label for="repair-name">{{ t("init_page.owner_label") }}</label>
        <input
          id="repair-name"
          v-model="ownerName"
          class="nfc-input"
          type="text"
        />
        <small v-if="ownerNameBytes > COUNTER_FROM_BYTES" class="byte-counter" :class="{ 'over-limit': isNameTooLong }">
          {{ t("init_page.owner_counter", { count: ownerNameBytes }) }}
        </small>
      </div>

      <p v-if="nameError" class="validation-error" role="alert">
        {{ nameError }}
      </p>

      <div class="form-group">
        <label for="repair-creation-year">{{ t("init_page.year_label") }}</label>
        <input
          id="repair-creation-year"
          v-model.number="creationYear"
          class="nfc-input"
          type="number"
          min="2000"
          max="2100"
          required
        />
      </div>

      <fieldset v-for="group in spotGroups" :key="group.year">
        <legend>{{ group.year }}</legend>
        <label v-for="spot in group.spots" :key="spot.id" class="spot-option">
          <input
            type="checkbox"
            :checked="isCollected(group.year, spot.id)"
            @change="toggleSpot(group.year, spot.id)"
          />
          <span>{{ spot.id }}. {{ spot.name }}</span>
        </label>
      </fieldset>

      <button
        type="submit"
        class="counter wide-btn"
        :disabled="isWriting || !ownerName.trim() || isNameTooLong"
      >
        {{ t("repair_page.save") }}
      </button>

      <button
        v-if="!confirmingErase"
        type="button"
        class="erase-btn"
        :disabled="isWriting"
        @click="confirmingErase = true"
      >
        {{ t("repair_page.erase") }}
      </button>
      <div v-else class="erase-confirm" role="alertdialog" aria-labelledby="erase-warning">
        <p id="erase-warning">{{ t("repair_page.erase_warning") }}</p>
        <div class="erase-actions">
          <button
            type="button"
            class="erase-btn"
            :disabled="isWriting"
            @click="handleErase"
          >
            {{ t("repair_page.erase_confirm") }}
          </button>
          <button type="button" class="counter" @click="confirmingErase = false">
            {{ t("repair_page.cancel") }}
          </button>
        </div>
      </div>
    </form>
  </div>
</template>

<script setup lang="ts">
import { computed, ref, shallowRef } from "vue";
import { useI18n } from "vue-i18n";
import { useNfc } from "../composables/useNfc";
import { useHuntData } from "../composables/useHuntData";
import { NfcSessionError } from "../composables/nfcSession";
import {
  COUNTER_FROM_BYTES,
  MAX_OWNER_NAME_BYTES,
  ownerNameByteLength,
  validateOwnerName,
} from "../composables/useOwnerName";
import type { WandLedgerRead } from "../utils/wandLedgerCodec";

const emit = defineEmits<{
  requestNfcConsent: [retry: () => Promise<void>];
}>();

const { t } = useI18n();
const {
  isWriting,
  status,
  nfcCompatMessage,
  nfcSupported,
  readWand,
  repairWand,
  eraseWand,
} = useNfc();
const { hunts, uiYears, availableSpotIdsByYear } = useHuntData();

const read = shallowRef<WandLedgerRead | null>(null);
const ownerName = ref("");
const creationYear = ref(0);
const collected = ref<Record<number, number[]>>({});
const confirmingErase = ref(false);

const ownerNameBytes = computed(() => ownerNameByteLength(ownerName.value));
const isNameTooLong = computed(
  () => ownerNameBytes.value > MAX_OWNER_NAME_BYTES,
);
const nameError = computed(() =>
  isNameTooLong.value
    ? t("init_page.error_name_too_long", { count: ownerNameBytes.value })
    : "",
);

const needsAttention = computed(() =>
  read.value?.diagnostics.some(({ code }) => code !== "metadata-missing"),
);

// Include what the wand holds even when no published hunt describes it, so
// saving never drops something the organiser cannot see.
const spotGroups = computed(() => {
  const onWand = read.value?.hunts ?? {};
  const years = new Set([...uiYears.value, ...Object.keys(onWand).map(Number)]);
  return [...years]
    .sort((a, b) => b - a)
    .map((year) => {
      const ids = new Set([
        ...(availableSpotIdsByYear.value[year] ?? []),
        ...(onWand[year] ?? []),
      ]);
      return {
        year,
        spots: [...ids]
          .sort((a, b) => a - b)
          .map((id) => ({
            id,
            name:
              hunts.value[year]?.spots[String(id)]?.name ??
              t("repair_page.unknown_spot"),
          })),
      };
    });
});

function isCollected(year: number, spotId: number): boolean {
  return collected.value[year]?.includes(spotId) ?? false;
}

function toggleSpot(year: number, spotId: number) {
  const current = collected.value[year] ?? [];
  collected.value[year] = current.includes(spotId)
    ? current.filter((id) => id !== spotId)
    : [...current, spotId];
}

function closeWand() {
  read.value = null;
  confirmingErase.value = false;
}

async function handleRead() {
  closeWand();
  try {
    const result = await readWand();
    ownerName.value = result.metadata?.ownerName ?? "";
    creationYear.value =
      result.metadata?.creationYear ??
      uiYears.value[0] ??
      new Date().getFullYear();
    collected.value = Object.fromEntries(
      Object.entries(result.hunts).map(([year, ids]) => [year, [...ids]]),
    );
    read.value = result;
    // The filled form shows that the read worked.
    status.value = "";
  } catch (error: unknown) {
    if (error instanceof NfcSessionError && error.reason === "permission-denied") {
      emit("requestNfcConsent", handleRead);
    }
  }
}

async function handleSave() {
  if (!read.value) return;
  const validation = validateOwnerName(ownerName.value);
  if (!validation.ok) return;
  try {
    await repairWand(read.value, {
      ownerName: validation.trimmed,
      creationYear: creationYear.value,
      hunts: collected.value,
    });
    closeWand();
  } catch {
    // The status describes the failure. Keep the form so it can be retried.
  }
}

async function handleErase() {
  if (!read.value) return;
  try {
    await eraseWand(read.value);
    closeWand();
  } catch {
    // The status describes the failure.
  }
}
</script>

<style scoped>
.repair-content {
  padding: 2rem;
  margin-top: 1rem;
}

.note {
  font-size: 0.9rem;
}

.wide-btn {
  width: 100%;
  justify-content: center;
}

.nfc-status {
  margin-top: 1rem;
  text-align: center;
}

form {
  margin-top: 1.5rem;
}

.warning {
  margin-bottom: 1rem;
  color: var(--warning);
  font-size: 0.9rem;
}

.form-group {
  margin-bottom: 1.25rem;
}

.byte-counter {
  font-size: 0.75rem;
  color: var(--text);
  opacity: 0.6;
}

.byte-counter.over-limit {
  color: var(--danger);
  opacity: 1;
}

.validation-error {
  margin-bottom: 1rem;
}

legend {
  color: var(--text-h);
  font-size: 0.9rem;
  font-weight: 600;
}

fieldset {
  margin: 0 0 1.25rem;
  padding: 0.75rem 1rem;
  border: 1px solid var(--border);
  border-radius: var(--radius);
}

.spot-option {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  min-height: 2.75rem;
  text-align: left;
  cursor: pointer;
}

.spot-option input {
  flex: none;
  width: 1.25rem;
  height: 1.25rem;
  margin: 0;
  appearance: none;
  display: grid;
  place-items: center;
  border: 1px solid var(--accent-border);
  border-radius: 4px;
  background: var(--bg-deep);
  cursor: pointer;
}

.spot-option input:checked {
  border-color: var(--accent);
  background: var(--gradient-gold);
}

.spot-option input:checked::before {
  content: "";
  width: 0.3rem;
  height: 0.6rem;
  margin-top: -0.15rem;
  border: solid var(--bg);
  border-width: 0 2px 2px 0;
  transform: rotate(45deg);
}

.spot-option input:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: 2px;
}

.erase-btn {
  width: 100%;
  min-height: 2.75rem;
  margin-top: 1rem;
  padding: 0.5rem 1rem;
  border: 1px solid var(--danger);
  border-radius: var(--radius);
  box-shadow:
    inset 0 0 0 3px rgba(var(--bg-rgb), 0.55),
    inset 0 0 0 4px rgba(248, 113, 113, 0.22);
  background: none;
  color: var(--danger);
  font: inherit;
  cursor: pointer;
}

.erase-confirm {
  margin-top: 1rem;
  color: var(--danger);
  font-size: 0.9rem;
}

.erase-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin-top: 0.75rem;
}

.erase-actions > * {
  flex: 1 0 auto;
  width: auto;
  justify-content: center;
  margin: 0;
}
</style>
