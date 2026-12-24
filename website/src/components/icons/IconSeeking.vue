<template>
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="currentColor"
    class="icon-svg"
  >
    <!-- The wand itself; set --wand-wood to show it in its own colour -->
    <path
      class="wand-wood"
      :d="WAND_PATH"
      transform="translate(15.6 8.4) rotate(45)"
    />
    <!-- Star at the tip, with two sparks -->
    <g class="wand-star">
      <path :d="STAR_PATH" transform="translate(17.6 6.4) scale(1.15)" />
      <path :d="STAR_PATH" transform="translate(10.6 4) scale(.4)" />
      <path :d="STAR_PATH" transform="translate(20.6 13.6) scale(.36)" />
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
  overflow: visible;
}

.wand-wood {
  fill: var(--wand-wood, currentColor);
}
</style>
