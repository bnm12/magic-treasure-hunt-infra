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
    <!-- A wand crossing a magic circle -->
    <circle cx="13.5" cy="10.5" r="8.2" opacity="0.65" />
    <path
      :d="WAND_PATH"
      fill="currentColor"
      stroke="none"
      transform="translate(12.4 11.6) rotate(45) scale(.86)"
    />
    <path :d="STAR_PATH" fill="currentColor" stroke="none" transform="translate(14.2 9.8) scale(1.05)" />
  </svg>
</template>

<script setup lang="ts">
import { STAR_PATH, WAND_PATH } from "./wandShape";
</script>

<style scoped>
.icon-svg {
  width: 1em;
  height: 1em;
  display: block;
}
</style>
