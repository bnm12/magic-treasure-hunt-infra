<template>
  <div class="page-layout">
    <!-- Constrained content column -->
    <div class="page-layout__column">
      <!-- PageHero — only rendered when heroTitle is provided -->
      <PageHero
        v-if="heroTitle"
        :icon="heroIcon!"
        :eyebrow="heroEyebrow ?? ''"
        :title="heroTitle"
        :copy="heroCopy"
        :compact="heroCompact"
        :brand="heroBrand"
        :quiet="heroQuiet"
        :no-spin="heroNoSpin"
        :show-indicator="heroShowIndicator"
        :indicator-active="heroIndicatorActive"
        :indicator-label="heroIndicatorLabel"
      />

      <!-- Page-specific content -->
      <div class="page-layout__content">
        <slot />
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Component } from "vue";
import PageHero from "./PageHero.vue";

withDefaults(
  defineProps<{
    // ── PageHero — all optional ──────────────────────────────────────────
    // The hero is only rendered when heroTitle is provided.
    // If heroTitle is omitted, no hero appears and no empty space is reserved.
    heroIcon?: Component;
    heroEyebrow?: string;
    heroTitle?: string;
    heroCopy?: string;
    heroCompact?: boolean;
    heroBrand?: boolean;
    heroQuiet?: boolean;
    heroNoSpin?: boolean;
    heroShowIndicator?: boolean;
    heroIndicatorActive?: boolean;
    heroIndicatorLabel?: string;
  }>(),
  {
    heroCompact: false,
    heroBrand: false,
    heroQuiet: false,
    heroNoSpin: false,
    heroShowIndicator: false,
    heroIndicatorActive: false,
  }
);
</script>

<style scoped>
/* ── Outer wrapper ─────────────────────────────────────────────────────── */
.page-layout {
  display: flex;
  flex-direction: column;
  min-height: 100%;
  width: 100%;
  /* Entry animation — fires when PageLayout mounts (i.e. when the tab changes) */
  animation: reveal-up 0.35s ease;
}

/* ── Constrained content column ────────────────────────────────────────── */
/*
  Single canonical content width for the entire app.
  All pages render their content inside this column.
  The 5rem bottom padding gives space for the fixed BottomNav.
*/
.page-layout__column {
  width: 100%;
  max-width: 680px;
  margin: 0 auto;
  box-sizing: border-box;
  padding: 0 0 5rem;
}

/* ── Inner content area ─────────────────────────────────────────────────── */
/*
  Horizontal padding lives here so the PageHero (which manages its own
  internal padding) sits flush edge-to-edge while slot content is inset.
  Exception: HuntView has its own 1rem padding on its root element — that
  is fine because it renders inside this container.
*/
.page-layout__content {
  padding: 0 1rem;
}
</style>
