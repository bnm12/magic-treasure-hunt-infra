<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    class="icon-svg"
  >
    <!-- Magic circle -->
    <circle cx="13" cy="11" r="9.4" stroke-width="1.2" opacity="0.6" />
    <circle
      cx="13"
      cy="11"
      r="6.8"
      stroke-width="1"
      stroke-dasharray="1 2.05"
      opacity="0.6"
    />
    <g fill="currentColor" stroke="none">
      <path :d="WAND_PATH" transform="translate(12.6 11.4) rotate(45) scale(.82)" />
      <path :d="STAR_PATH" transform="translate(14 10) scale(.85)" />
    </g>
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
