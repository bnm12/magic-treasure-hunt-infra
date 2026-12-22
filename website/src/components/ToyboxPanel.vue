<template>
  <section class="toybox-panel">
    <div class="toybox-section glass-card language-section">
      <h3>
        <span class="section-icon" aria-hidden="true">&#127760;</span>
        {{ t('language.label') }}
      </h3>
      <div class="language-buttons">
        <button
          v-for="locale in supportedLocales"
          :key="locale"
          class="lang-btn"
          :class="{ active: currentLocale() === locale }"
          type="button"
          @click="setLocale(locale as SupportedLocale)"
        >
          {{ t(`language.${locale}`) }}
        </button>
      </div>
    </div>

    <div class="toybox-divider" aria-hidden="true">
      <span class="toybox-divider-core"></span>
    </div>

    <div v-if="showInstallAction" class="toybox-section glass-card">
      <h3>
        <span class="section-icon" aria-hidden="true">&#11015;</span>
        {{ t('toybox.install_title') }}
      </h3>
      <p class="note">{{ t('toybox.install_note') }}</p>

      <div class="nfc-controls">
        <button @click="emit('install')" type="button" class="counter">
          &#10022; {{ t('toybox.install_btn') }}
        </button>
      </div>
    </div>

    <div v-if="showInstallAction" class="toybox-divider" aria-hidden="true">
      <span class="toybox-divider-core"></span>
    </div>

    <div class="toybox-section glass-card">
      <h3>
        <span class="section-icon" aria-hidden="true">&#9998;</span>
        {{ t('toybox.action_title') }}
      </h3>
      <p class="note">{{ t('toybox.action_note') }}</p>

      <div class="form-group">
        <label for="toy-action">{{ t('toybox.action_label') }}</label>
        <select v-model="toyAction" id="toy-action" class="nfc-input">
          <option
            v-for="action in toyboxActions"
            :key="action.id"
            :value="action.id"
          >
            {{ t(`toybox.actions.${action.id}.label`) }}
          </option>
        </select>
      </div>

      <p class="action-summary">
        {{ t(`toybox.actions.${toyAction}.description`) }}
      </p>

      <div
        v-for="field in selectedActionDefinition?.fields ?? []"
        :key="field.key"
        class="form-group"
      >
        <label :for="`toy-${field.key}`">
          {{ t(`toybox.actions.${toyAction}.fields.${field.key}.label`) }}
          <span v-if="field.optional" class="optional-mark">{{ t('toybox.optional') }}</span>
        </label>

        <textarea
          v-if="field.type === 'textarea'"
          :id="`toy-${field.key}`"
          v-model="toyFields[field.key]"
          class="nfc-input nfc-textarea"
          :placeholder="t(`toybox.actions.${toyAction}.fields.${field.key}.placeholder`)"
          rows="3"
        ></textarea>

        <input
          v-else
          :id="`toy-${field.key}`"
          v-model="toyFields[field.key]"
          class="nfc-input"
          :type="field.type ?? 'text'"
          :placeholder="t(`toybox.actions.${toyAction}.fields.${field.key}.placeholder`)"
        />
      </div>

      <p v-if="validationError" class="validation-error" role="alert">
        {{ validationError }}
      </p>

      <div class="nfc-controls">
        <button
          :disabled="isWriting"
          @click="handleWrite"
          type="button"
          class="counter"
        >
          {{ isWriting ? t('toybox.writing_btn') : t('toybox.write_btn') }}
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { useI18n } from "vue-i18n";
import { useLocale } from "../composables/useLocale";
import type { SupportedLocale } from "../composables/useLocale";
import {
  buildToyRecord,
  createEmptyToyRecordFields,
  TOYBOX_ACTIONS,
  type ToyRecordAction,
  type ToyRecordWriteRequest,
} from "../utils/toyboxRecord1";

const { t } = useI18n();
const { setLocale, currentLocale, supportedLocales } = useLocale();

defineProps<{
  isWriting: boolean;
  showInstallAction: boolean;
}>();

const emit = defineEmits<{
  write: [payload: ToyRecordWriteRequest];
  install: [];
}>();

const toyboxActions = TOYBOX_ACTIONS;
const toyAction = ref<ToyRecordAction>("url");
const toyFields = ref<Record<string, string>>(
  createEmptyToyRecordFields("url"),
);
const validationError = ref("");

const selectedActionDefinition = computed(() =>
  toyboxActions.find((action) => action.id === toyAction.value),
);

watch(toyAction, (action) => {
  toyFields.value = createEmptyToyRecordFields(action);
  validationError.value = "";
});

function handleWrite() {
  validationError.value = "";
  const request: ToyRecordWriteRequest = {
    action: toyAction.value,
    fields: { ...toyFields.value },
  };

  try {
    buildToyRecord(request);
  } catch (error) {
    validationError.value = (error as Error).message;
    return;
  }

  emit("write", request);
}
</script>

<style scoped>
.toybox-panel {
  padding: 0;
}

.toybox-section {
  padding: 1.25rem;
  margin-bottom: 0;
}

.toybox-section h3 {
  margin: 0 0 0.5rem;
  font-size: 1rem;
  color: var(--text-h);
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.section-icon {
  font-size: 1rem;
  color: var(--accent);
}

.note {
  color: var(--text);
  font-size: 0.85rem;
  margin-bottom: 1.25rem;
  line-height: 1.5;
}

.action-summary {
  margin: -0.5rem 0 1rem;
  font-size: 0.82rem;
  color: var(--text);
  opacity: 0.85;
}

.form-group {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  margin-bottom: 1rem;
}

.form-group label {
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--text-h);
  text-transform: uppercase;
  letter-spacing: 0.5px;
}

.optional-mark {
  color: var(--text);
  opacity: 0.7;
  font-weight: 500;
  text-transform: none;
  letter-spacing: 0;
}

.form-group small {
  font-size: 0.75rem;
  color: var(--text);
  opacity: 0.6;
  margin-top: 0.15rem;
}

.validation-error {
  color: var(--danger);
  font-size: 0.8rem;
  margin: -0.5rem 0 0.75rem;
  display: flex;
  align-items: center;
  gap: 0.3rem;
}

.nfc-textarea {
  min-height: 5.25rem;
  resize: vertical;
}

.nfc-controls {
  width: 100%;
  justify-content: center;
}

.nfc-controls .counter {
  width: 100%;
  justify-content: center;
  text-align: center;
}

.toybox-divider {
  display: block;
  position: relative;
  height: 16px;
  margin: 1.5rem 0;
}

.toybox-divider::before {
  content: "";
  position: absolute;
  top: 50%;
  left: 0;
  right: 0;
  height: 2px;
  transform: translateY(-50%);
  border-radius: 999px;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(212, 168, 67, 0.18) 14%,
    rgba(212, 168, 67, 0.58) 34%,
    rgba(244, 217, 122, 0.96) 50%,
    rgba(212, 168, 67, 0.58) 66%,
    rgba(212, 168, 67, 0.18) 86%,
    transparent
  );
  box-shadow:
    0 0 12px rgba(212, 168, 67, 0.16),
    0 0 24px rgba(212, 168, 67, 0.08);
}

.toybox-divider-core {
  position: absolute;
  top: 50%;
  left: 50%;
  width: 12px;
  height: 12px;
  transform: translate(-50%, -50%);
  border-radius: 999px;
  background: radial-gradient(
    circle,
    rgba(244, 217, 122, 1) 0%,
    rgba(212, 168, 67, 0.95) 48%,
    rgba(212, 168, 67, 0) 100%
  );
  box-shadow:
    0 0 14px rgba(244, 217, 122, 0.45),
    0 0 28px rgba(212, 168, 67, 0.2);
}

/* Rules moved from style.css — only used in this component */

.nfc-note {
  margin-bottom: 1rem;
  font-size: 0.85rem;
  opacity: 0.7;
}

.nfc-compat {
  margin-bottom: 1rem;
  padding: 0.75rem 1rem;
  border-radius: 10px;
  border: 1px solid var(--danger);
  background: rgba(248, 113, 113, 0.08);
  color: var(--danger);
  font-size: 0.85rem;
}

.nfc-status {
  margin-top: 0.75rem;
  font-size: 0.9rem;
  color: var(--accent);
  padding: 0.5rem 0.75rem;
  border-radius: 8px;
  background: var(--accent-bg);
  border: 1px solid var(--accent-border);
}

.language-section {
  padding: 1.25rem;
}

.language-buttons {
  display: flex;
  gap: 0.5rem;
  margin-top: 0.5rem;
}

.lang-btn {
  padding: 0.4rem 1.25rem;
  border-radius: 10px;
  border: 1.5px solid var(--border);
  background: var(--bg-card);
  color: var(--text);
  font-family: var(--sans);
  font-size: 0.85rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.25s ease;
}

.lang-btn:hover {
  border-color: var(--accent-border);
  color: var(--accent);
}

.lang-btn.active {
  background: var(--accent-bg);
  border-color: var(--accent);
  color: var(--accent);
  box-shadow: var(--glow-gold);
}
</style>
