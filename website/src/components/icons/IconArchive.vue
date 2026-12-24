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
    <!-- A closed book with a star on the cover -->
    <path d="M19.5 17.5V3H7A2.5 2.5 0 0 0 4.5 5.5V18.5" />
    <path d="M19.5 17.5H7A1.8 1.8 0 0 0 7 21H19.5" />
    <path :d="STAR_PATH" fill="currentColor" stroke="none" transform="translate(12.2 10.2) scale(0.95)" />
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
