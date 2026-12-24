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
    <!-- An open chest with something magic inside -->
    <path d="M4 12.5H20V20H4Z" />
    <path d="M4 12.5L6 9.5H8M20 12.5L18 9.5H16" />
    <path d="M10.5 12.5V15.5H13.5V12.5" />
    <path :d="STAR_PATH" fill="currentColor" stroke="none" transform="translate(12 5.6) scale(1.05)" />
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
