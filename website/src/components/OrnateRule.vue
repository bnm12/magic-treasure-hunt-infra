<template>
  <svg class="ornate-rule" viewBox="-120 -9 240 18" aria-hidden="true">
    <path class="ornate-rule__gem" d="M0-6Q1-1 6 0Q1 1 0 6Q-1 1-6 0Q-1-1 0-6Z" />
    <g v-for="side in [1, -1]" :key="side" :transform="`scale(${side} 1)`">
      <path
        class="ornate-rule__line"
        d="M10 0C16-7 25-7 27-2C28.5 2 23 3.5 22.5 .5M10 0C18 6 30 5 42 0H84"
      />
      <path d="M34 2.5C38-3 44-5 50-5C47-1 42 2 34 2.5Z" />
      <path d="M88-1.5L91 0L88 1.5L85 0Z" />
      <circle cx="97" r="1" />
      <circle cx="104" r=".7" />
      <circle cx="110" r=".5" />
    </g>
  </svg>
</template>

<style scoped>
.ornate-rule {
  display: block;
  width: min(240px, 72%);
  margin-inline: auto;
  overflow: visible;
  fill: var(--accent);
}

.ornate-rule__line {
  fill: none;
  stroke: var(--accent);
  stroke-width: 1;
  stroke-linecap: round;
}

.ornate-rule__gem {
  fill: var(--accent-bright);
  filter: drop-shadow(0 0 4px rgba(var(--accent-rgb), 0.8));
}
</style>
