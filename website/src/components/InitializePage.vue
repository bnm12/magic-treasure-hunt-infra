<template>
  <div>
    <div class="initialize-content glass-card">
      <div class="form-group">
        <label for="wand-name">{{ t('init_page.owner_label') }}</label>
        <input
          v-model="wandName"
          id="wand-name"
          ref="nameInput"
          class="nfc-input"
          type="text"
          :placeholder="t('init_page.owner_placeholder')"
          @keyup.enter="handleInitWand"
        />
        <div class="input-footer">
          <small v-if="wandNameBytes > COUNTER_FROM_BYTES" :class="{ 'over-limit': isOverLimit }">
            {{ t('init_page.owner_counter', { count: wandNameBytes }) }}
          </small>
          <button @click="clearName" class="clear-btn" v-if="wandName">
            {{ t('init_page.clear') }}
          </button>
        </div>
      </div>

      <div class="form-group">
        <label for="wand-creation-year">{{ t('init_page.year_label') }}</label>
        <select
          :value="creationYear"
          @change="
            creationYearOverride = +($event.target as HTMLSelectElement).value
          "
          id="wand-creation-year"
          class="nfc-input"
          :disabled="isLoading || availableYears.length === 0"
        >
          <option v-for="year in availableYears" :key="year" :value="year">
            {{ year }}
          </option>
        </select>
      </div>

      <p v-if="nfcCompatMessage" class="validation-error" role="alert">
        {{ nfcCompatMessage }}
      </p>
      <p v-if="status && !nfcCompatMessage && !lastInitialized" class="nfc-status">{{ status }}</p>
      <p v-if="displayError" class="validation-error" role="alert">
        {{ displayError }}
      </p>

      <div class="nfc-controls">
        <button
          :disabled="isWriting || !wandName.trim() || !nfcSupported()"
          @click="handleInitWand"
          type="button"
          class="counter primary-btn"
        >
          {{ isWriting ? t('init_page.btn_busy') : t('init_page.btn') }}
        </button>
      </div>

      <div v-if="lastInitialized" class="success-message" role="status">
        <IconCheck class="success-icon" aria-hidden="true" />
        {{ t(keptProgress ? 'init_page.kept' : 'init_page.success', { name: lastInitialized }) }}
      </div>
    </div>

    <div class="history-section" v-if="history.length > 0">
      <h3>{{ t('init_page.history_title') }}</h3>
      <ul class="history-list">
        <li v-for="(name, index) in history" :key="index" class="history-item">
          <span class="history-name">{{ name }}</span>
          <IconCheck class="history-check" aria-hidden="true" />
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
import IconCheck from "./icons/IconCheck.vue";
import { ref, computed, onMounted } from "vue";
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

const emit = defineEmits<{
  requestNfcConsent: [retry: () => Promise<void>];
}>();

const { t } = useI18n();
const wandName = ref("");
const error = ref("");
const lastInitialized = ref("");
const keptProgress = ref(false);
const history = ref<string[]>([]);
const nameInput = ref<HTMLInputElement | null>(null);
const creationYearOverride = ref<number>(0);

const { isWriting, status, nfcCompatMessage, nfcSupported, initializeWand } =
  useNfc();
const { uiYears: availableYears, isLoading } = useHuntData();

const wandNameBytes = computed(() => ownerNameByteLength(wandName.value));
const isOverLimit = computed(() => wandNameBytes.value > MAX_OWNER_NAME_BYTES);
const displayError = computed(() => {
  if (isOverLimit.value) {
    return t("init_page.error_name_too_long", { count: wandNameBytes.value });
  }
  return error.value;
});

const creationYear = computed(() => {
  if (
    creationYearOverride.value > 0 &&
    availableYears.value.includes(creationYearOverride.value)
  ) {
    return creationYearOverride.value;
  }
  return availableYears.value[0] ?? new Date().getFullYear();
});

function clearName() {
  wandName.value = "";
  error.value = "";
  nameInput.value?.focus();
}

async function handleInitWand() {
  error.value = "";
  if (isWriting.value) return;

  const validation = validateOwnerName(wandName.value);
  if (!validation.ok) {
    error.value =
      validation.reason === "required"
        ? t("init_page.error_name_required")
        : t("init_page.error_name_too_long", { count: validation.bytes });
    return;
  }
  if (!nfcSupported()) {
    error.value = t("init_page.error_no_nfc");
    return;
  }
  if (!creationYear.value) {
    error.value = t("init_page.error_no_year");
    return;
  }

  lastInitialized.value = "";
  try {
    ({ keptProgress: keptProgress.value } = await initializeWand(
      validation.trimmed,
      creationYear.value,
    ));
    lastInitialized.value = validation.trimmed;
    history.value.unshift(validation.trimmed);
    if (history.value.length > 5) {
      history.value.pop();
    }
    wandName.value = "";
    nameInput.value?.focus();
  } catch (e) {
    if (e instanceof NfcSessionError && e.reason === "permission-denied") {
      emit("requestNfcConsent", handleInitWand);
      return;
    }
    error.value = `Error: ${(e as Error).message}`;
  }
}

onMounted(() => {
  nameInput.value?.focus();
});
</script>

<style scoped>
.initialize-content {
  padding: 2rem;
  margin-top: 1rem;
}

.form-group {
  margin-bottom: 1.5rem;
}

.form-group label {
  text-transform: uppercase;
  letter-spacing: 1px;
}

.input-footer {
  display: flex;
  align-items: center;
  gap: 1rem;
  margin-top: 0.25rem;
}

.input-footer small {
  font-size: 0.75rem;
  color: var(--text);
  opacity: 0.6;
}

.input-footer small.over-limit {
  color: var(--danger);
  opacity: 1;
}

.clear-btn {
  background: none;
  border: none;
  color: var(--accent);
  font-family: inherit;
  font-size: 0.75rem;
  cursor: pointer;
  padding: 2px 5px;
  opacity: 0.8;
}

.clear-btn:hover {
  opacity: 1;
  text-decoration: underline;
}

.validation-error {
  margin-bottom: 1rem;
}

.nfc-controls {
  margin-top: 1rem;
}

.success-message {
  margin-top: 1.5rem;
  padding: 1rem;
  background: var(--enamel);
  border: 1px solid var(--accent-border);
  border-radius: var(--radius);
  box-shadow: var(--double-rule);
  color: var(--enamel-text);
  text-align: center;
  font-size: 0.9rem;
  animation: reveal-up 0.3s ease;
}

.success-icon {
  display: inline-block;
  vertical-align: -0.15em;
  margin-right: 0.4rem;
}

.history-section {
  margin-top: 3rem;
}

.history-section h3 {
  font-size: 0.8rem;
  text-transform: uppercase;
  letter-spacing: 1px;
  color: var(--text);
  opacity: 0.6;
  margin-bottom: 1rem;
  text-align: center;
}

.history-list {
  list-style: none;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.history-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 0.75rem 1rem;
  background: rgba(var(--veil-rgb), 0.06);
  border-radius: var(--radius);
  font-size: 0.9rem;
  color: var(--text);
}

.history-check {
  color: var(--collected);
  font-weight: bold;
}
</style>
