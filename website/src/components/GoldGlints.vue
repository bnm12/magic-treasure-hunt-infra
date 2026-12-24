<template>
  <span class="glints" aria-hidden="true">
    <svg
      v-for="(glint, i) in GLINTS"
      :key="i"
      class="glint"
      viewBox="-4 -4 8 8"
      :style="{
        left: glint.x + '%',
        top: glint.y + '%',
        width: glint.size + 'px',
        animationDelay: i * 2.3 + 1.5 + 's',
      }"
    >
      <path :d="STAR_PATH" />
    </svg>
  </span>
</template>

<script setup lang="ts">
import { STAR_PATH } from "./icons/wandShape";

/* One at a time, on the gold of the frame: light catching metal. */
const GLINTS = [
  { x: 5, y: 7, size: 16 },
  { x: 72, y: 38, size: 12 },
  { x: 95, y: 93, size: 18 },
  { x: 30, y: 62, size: 11 },
  { x: 94, y: 8, size: 13 },
];
</script>

<style scoped>
.glints {
  position: absolute;
  inset: 0;
  pointer-events: none;
}

.glint {
  position: absolute;
  aspect-ratio: 1;
  translate: -50% -50%;
  overflow: visible;
  fill: var(--glint);
  opacity: 0;
  filter: drop-shadow(0 0 4px rgba(var(--accent-rgb), 0.9));
  animation: glint 11.5s ease-in-out infinite;
}

@keyframes glint {
  0%,
  9%,
  100% {
    opacity: 0;
    transform: scale(0.2) rotate(-20deg);
  }
  4% {
    opacity: 0.95;
    transform: scale(1) rotate(8deg);
  }
}
</style>
