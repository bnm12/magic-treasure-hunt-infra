<template>
  <div
    class="scan-circle"
    :class="{
      'scan-circle--activated': activated,
      'scan-circle--settled': settled,
    }"
    aria-hidden="true"
  >
    <div class="scan-circle__halo"></div>
    <svg class="scan-circle__art" viewBox="-210 -210 420 420">
      <g class="scan-circle__geometry">
        <path :d="STAR" />
        <circle r="168" />
        <circle r="96" stroke-dasharray="3 5" />
        <circle r="74" />
      </g>
      <circle class="scan-circle__rim" r="204" />
      <g class="scan-circle__band scan-circle__band--outer">
        <path
          v-for="(rune, i) in outerRunes"
          :key="i"
          class="scan-circle__rune"
          :d="rune.d"
          :transform="rune.transform"
          :style="{ '--order': i / outerRunes.length }"
        />
      </g>
      <g class="scan-circle__band scan-circle__band--inner">
        <path
          v-for="(rune, i) in innerRunes"
          :key="i"
          :d="rune.d"
          :transform="rune.transform"
        />
      </g>
      <g class="scan-circle__nodes">
        <circle
          v-for="angle in NODE_ANGLES"
          :key="angle"
          r="3"
          cy="-168"
          :transform="`rotate(${angle})`"
        />
      </g>
    </svg>
    <div v-if="!settled" class="scan-circle__core">
      <slot />
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { runeCircle, runePath } from "../utils/runes";

const props = defineProps<{
  /** The wand has answered: light the runes, then draw the circle together. */
  activated?: boolean;
  /** Written around the circle in runes. */
  name?: string;
  /** A quiet backdrop without a core, opening once. */
  settled?: boolean;
}>();

const IDLE_WORD = "tryllestavsprojekt";
const NODE_ANGLES = [0, 45, 90, 135, 180, 225, 270, 315];
/* two squares, with their corners on the inner edge of the rune band */
const STAR = "M0-168L168 0L0 168L-168 0ZM119-119V119H-119V-119Z";

function placeRunes(
  slots: (string | null)[],
  radius: number,
  maxScale: number,
) {
  const scale = Math.min(
    maxScale,
    (2 * Math.PI * radius) / slots.length / 11,
  );
  return slots.map((letter, i) => ({
    d: letter ? runePath(letter) : "M4 7V9",
    transform: `rotate(${(i / slots.length) * 360}) translate(0 ${-radius}) scale(${scale}) translate(-4 -8)`,
  }));
}

const outerRunes = computed(() =>
  placeRunes(runeCircle(props.name ?? IDLE_WORD, IDLE_WORD, 24, 40), 186, 1.25),
);
const innerRunes = computed(() =>
  placeRunes(runeCircle(props.name ?? IDLE_WORD, IDLE_WORD, 18, 38), 85, 0.72),
);
</script>

<style scoped>
.scan-circle {
  position: relative;
  width: min(420px, 90vw);
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  pointer-events: none;
}

.scan-circle__halo {
  position: absolute;
  inset: 8%;
  border-radius: 50%;
  background: radial-gradient(
    circle,
    rgba(var(--accent-rgb), 0.14) 0%,
    rgba(var(--accent-rgb), 0.05) 38%,
    rgba(var(--accent2-rgb), 0.05) 58%,
    transparent 72%
  );
  animation: halo-breathe 8s ease-in-out infinite;
}

.scan-circle__art {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  fill: none;
  stroke: var(--accent-bright);
  stroke-linecap: round;
  stroke-linejoin: round;
}

.scan-circle__geometry {
  stroke-width: 1;
  opacity: 0.26;
}

.scan-circle__rim {
  stroke-width: 1.2;
  opacity: 0.4;
}

.scan-circle__band--outer {
  stroke-width: 1.5;
  opacity: 0.62;
  animation: band-turn 140s linear infinite;
}

.scan-circle__band--inner {
  stroke-width: 1.4;
  opacity: 0.4;
  animation: band-turn 100s linear infinite reverse;
}

.scan-circle__nodes {
  fill: var(--accent-bright);
  stroke: none;
  opacity: 0.8;
  animation: node-glimmer 5s ease-in-out infinite;
}

.scan-circle__core {
  position: relative;
  width: 27%;
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  border-radius: 50%;
  background: radial-gradient(
    circle,
    rgba(var(--bg-rgb), 0.9) 0%,
    rgba(var(--bg-rgb), 0.7) 55%,
    transparent 80%
  );
}

:slotted(.scan-circle__icon) {
  font-size: 3rem;
  color: var(--accent);
  filter: drop-shadow(0 0 8px rgba(var(--accent-rgb), 0.3));
  animation: float 3s ease-in-out infinite;
}

/* ─── The wand answers ───
   The name lights up rune by rune, then the circle draws itself together.
   WAND_REVEAL_MS in useWandReveal.ts ends as the circle closes. */
.scan-circle--activated .scan-circle__rune {
  animation: rune-light 420ms ease-out both;
  animation-delay: calc(var(--order) * 620ms);
}

.scan-circle--activated .scan-circle__band--outer {
  opacity: 1;
}

.scan-circle--activated .scan-circle__art {
  animation: circle-gather 480ms cubic-bezier(0.6, 0, 0.8, 0.5) 940ms both;
}

.scan-circle--activated .scan-circle__halo {
  animation: halo-gather 1400ms ease-in both;
}

.scan-circle--activated .scan-circle__core {
  animation: core-yield 500ms ease-in 800ms both;
}

/* ─── Backdrop ─── */
.scan-circle--settled .scan-circle__art {
  animation: circle-open 1100ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

@keyframes halo-breathe {
  0%,
  100% {
    opacity: 0.7;
    transform: scale(0.97);
  }
  50% {
    opacity: 1;
    transform: scale(1.03);
  }
}

@keyframes band-turn {
  to {
    transform: rotate(360deg);
  }
}

@keyframes node-glimmer {
  0%,
  100% {
    opacity: 0.45;
  }
  50% {
    opacity: 0.95;
  }
}

@keyframes rune-light {
  0% {
    opacity: 0;
    stroke-width: 4;
    stroke: #fff6dc;
  }
  45% {
    opacity: 1;
    stroke-width: 3.2;
    stroke: #fff6dc;
  }
  100% {
    opacity: 1;
    stroke-width: 1.8;
  }
}

@keyframes circle-gather {
  0% {
    opacity: 1;
    transform: scale(1) rotate(0deg);
  }
  25% {
    opacity: 1;
    transform: scale(1.05) rotate(-6deg);
  }
  85% {
    opacity: 1;
  }
  100% {
    opacity: 0;
    transform: scale(0.12) rotate(90deg);
  }
}

@keyframes halo-gather {
  0% {
    opacity: 0.8;
    transform: scale(1);
  }
  60% {
    opacity: 1;
    transform: scale(1.12);
  }
  92% {
    opacity: 1;
    transform: scale(0.4);
  }
  100% {
    opacity: 0;
    transform: scale(0.9);
  }
}

@keyframes core-yield {
  to {
    opacity: 0;
    transform: scale(0.6);
  }
}

@keyframes circle-open {
  from {
    opacity: 0;
    transform: scale(0.12) rotate(-90deg);
  }
}
</style>
