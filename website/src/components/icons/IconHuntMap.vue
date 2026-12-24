<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.6"
    stroke-linecap="round"
    stroke-linejoin="round"
    class="icon-svg"
  >
    <!-- A folded map with a trail to a star -->
    <path d="M3 6.5L9 4L15 6.5L21 4V17.5L15 20L9 17.5L3 20Z" />
    <path d="M6.2 15.4H6.3M8.6 13H8.7M11.2 13.6H11.3" stroke-width="2" />
    <path :d="STAR_PATH" fill="currentColor" stroke="none" transform="translate(15.6 10.8) scale(0.95)" />
  </svg>
</template>

<script setup lang="ts">
import { STAR_PATH } from "./wandShape";
</script>

<style scoped>
.icon-svg {
  width: 1em;
  height: 1em;
  display: block;
}
</style>
