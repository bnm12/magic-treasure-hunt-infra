<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    stroke-width="1.5"
    stroke-linecap="round"
    class="icon-svg"
  >
    <path
      :d="WAND_PATH"
      fill="currentColor"
      stroke="none"
      transform="translate(14 10) rotate(45)"
    />
    <!-- The tip reaching a spot -->
    <path d="M13.6 6.2A4.4 4.4 0 0 1 17.8 10.4" />
    <path d="M13.8 2.6A8 8 0 0 1 21.4 10.2" opacity="0.6" />
  </svg>
</template>

<script setup lang="ts">
import { WAND_PATH } from "./wandShape";
</script>

<style scoped>
.icon-svg {
  width: 1em;
  height: 1em;
  display: block;
}
</style>
