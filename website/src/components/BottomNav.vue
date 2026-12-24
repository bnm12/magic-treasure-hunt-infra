<template>
  <nav class="bottom-nav" role="tablist" :aria-label="t('nav.aria_label')">
    <button
      v-for="tab in tabs"
      :key="tab.id"
      class="nav-tab"
      :class="{ active: tab.id === modelValue }"
      role="tab"
      :aria-selected="tab.id === modelValue"
      type="button"
      @click="$emit('update:modelValue', tab.id)"
    >
      <span class="nav-icon">
        <component :is="tab.icon" />
      </span>
      <span class="nav-label">{{ tab.label }}</span>
      <span v-if="tab.id === modelValue" class="nav-indicator"></span>
    </button>
  </nav>
</template>

<script setup lang="ts">
import type { Component } from "vue";
import { useI18n } from "vue-i18n";

const { t } = useI18n();

export interface NavTab {
  id: string;
  label: string;
  icon: Component;
}

defineProps<{
  modelValue: string;
  tabs: NavTab[];
}>();

defineEmits<{
  "update:modelValue": [id: string];
}>();
</script>

<style scoped>
.bottom-nav {
  position: fixed;
  bottom: 0;
  left: 0;
  right: 0;
  z-index: 100;
  display: flex;
  justify-content: space-around;
  align-items: center;
  padding: 0.4rem 0.5rem;
  padding-bottom: calc(0.4rem + env(safe-area-inset-bottom, 0px));
  background: rgba(var(--bg-rgb), 0.92);
  backdrop-filter: blur(20px);
  -webkit-backdrop-filter: blur(20px);
  border-top: 1px solid var(--accent-border);
  box-shadow: 0 -4px 30px rgba(0, 0, 0, 0.4);
}

.bottom-nav::before {
  content: "";
  position: absolute;
  inset: 3px 0 auto;
  height: 1px;
  background: rgba(var(--accent-rgb), 0.16);
}

.nav-tab {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.2rem;
  padding: 0.5rem 1rem;
  border: none;
  background: transparent;
  color: var(--text);
  font-family: var(--sans);
  font-size: 0.7rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
  position: relative;
  border-radius: 12px;
  min-width: 4rem;
  letter-spacing: 0.3px;
  text-transform: uppercase;
}

.nav-tab:hover {
  color: var(--accent);
}

.nav-tab.active {
  color: var(--accent);
}

.nav-icon {
  font-size: 1.55rem;
  line-height: 1;
  transition:
    transform 0.3s ease,
    filter 0.3s ease;
}

.nav-tab.active .nav-icon {
  transform: scale(1.15);
  filter: drop-shadow(0 0 8px rgba(212, 168, 67, 0.5));
}

.nav-label {
  transition: color 0.3s ease;
}

/* A small gem set into the double line */
.nav-indicator {
  position: absolute;
  top: calc(-0.4rem + 1px);
  left: 50%;
  width: 9px;
  height: 9px;
  translate: -50% -50%;
  rotate: 45deg;
  background: var(--gradient-gold);
  border: 1px solid var(--bg);
  box-shadow: 0 0 10px rgba(var(--accent-rgb), 0.8);
  animation: indicator-appear 0.3s ease;
}

@keyframes indicator-appear {
  from {
    transform: scale(0);
  }
}
</style>
