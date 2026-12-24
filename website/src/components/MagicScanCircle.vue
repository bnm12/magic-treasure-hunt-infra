<template>
  <div
    class="scan-circle"
    :class="{
      'scan-circle--activated': activated,
      'scan-circle--settled': settled,
      'scan-circle--emptied': emptied,
    }"
    :style="{ '--clock': `${clock}ms` }"
    aria-hidden="true"
  >
    <div class="scan-circle__halo"></div>
    <svg ref="artRef" class="scan-circle__art" viewBox="-210 -210 420 420">
      <g class="scan-circle__geometry">
        <path :d="STAR" />
        <circle r="168" />
        <circle r="96" stroke-dasharray="3 5" />
        <circle r="74" />
      </g>
      <circle class="scan-circle__rim" r="204" />
      <circle class="scan-circle__gleam" r="204" pathLength="100" />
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
import { computed, ref } from "vue";
import type { CircleSnapshot } from "../utils/runeFlight";
import { runeCircle, runePath } from "../utils/runes";

const props = defineProps<{
  /** The wand has answered: light the runes. */
  activated?: boolean;
  /** Written around the circle in runes. */
  name?: string;
  /** A quiet backdrop without a core, opening once. */
  settled?: boolean;
  /** The outer runes have just flown off; they grow back quietly. */
  emptied?: boolean;
}>();

const artRef = ref<SVGSVGElement | null>(null);
/* Every circle turns by the same clock, so one can take over from another. */
const clock = -Math.round(performance.now());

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

const outerSlots = computed(() =>
  runeCircle(props.name ?? IDLE_WORD, IDLE_WORD, 24, 40),
);
const outerRunes = computed(() => placeRunes(outerSlots.value, 186, 1.25));
const innerRunes = computed(() =>
  placeRunes(runeCircle(props.name ?? IDLE_WORD, IDLE_WORD, 18, 38), 85, 0.72),
);

/** Where the circle and its outer runes are on screen right now. */
function snapshot(): CircleSnapshot | null {
  const art = artRef.value;
  const matrix = art?.getScreenCTM();
  if (!art || !matrix) return null;
  const wordLength = outerSlots.value.indexOf(null);
  const elements = art.querySelectorAll<SVGPathElement>(".scan-circle__rune");
  return {
    x: matrix.e,
    y: matrix.f,
    size: 420 * matrix.a,
    wordLength,
    runes: [...elements].map((element, i) => {
      const { a, b, c, d, e, f } = element.getScreenCTM() ?? matrix;
      return {
        d: outerRunes.value[i].d,
        letter: outerSlots.value[i] ? i % (wordLength + 1) : null,
        x: a * 4 + c * 8 + e,
        y: b * 4 + d * 8 + f,
        angle: (Math.atan2(b, a) * 180) / Math.PI,
        scale: Math.hypot(a, b),
      };
    }),
  };
}

defineExpose({ snapshot });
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

.scan-circle__gleam {
  stroke: var(--glint);
  stroke-width: 1.8;
  stroke-dasharray: 7 93;
  opacity: 0.75;
  filter: drop-shadow(0 0 5px var(--accent));
  animation: band-turn 16s linear var(--clock) infinite;
}

.scan-circle__band--outer {
  stroke-width: 1.5;
  opacity: 0.62;
  animation: band-turn 140s linear var(--clock) infinite;
}

.scan-circle__band--inner {
  stroke-width: 1.4;
  opacity: 0.4;
  animation: band-turn 100s linear var(--clock) infinite reverse;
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
  --wand-wood: var(--wood);
  font-size: min(7.25rem, 26vw);
  color: var(--accent-bright);
  filter: drop-shadow(0 0 8px rgba(var(--accent-rgb), 0.3));
  animation: float 3s ease-in-out infinite;
}

/* ─── The wand answers ───
   Its star flares and the name lights up rune by rune. The runes then leave
   the circle in RuneFlight.vue. */
.scan-circle--activated .scan-circle__rune {
  animation: rune-light 420ms ease-out both;
  animation-delay: calc(var(--order) * 620ms);
}

.scan-circle--activated .scan-circle__band--outer {
  opacity: 1;
}

.scan-circle--activated .scan-circle__halo {
  animation: halo-swell 1150ms ease-out both;
}

.scan-circle--activated .scan-circle__core {
  animation: core-yield 260ms ease-in 890ms both;
}

.scan-circle--activated :slotted(.scan-circle__icon) {
  animation: wand-flare 900ms ease-out both;
}

/* ─── Backdrop ─── */
.scan-circle--settled:not(.scan-circle--emptied) .scan-circle__art {
  animation: circle-open 1100ms cubic-bezier(0.16, 1, 0.3, 1) both;
}

.scan-circle--emptied .scan-circle__rune {
  animation: rune-return 1600ms ease-out both;
  animation-delay: calc(1500ms + var(--order) * 1200ms);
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

.scan-circle--settled .scan-circle__gleam {
  display: none;
}

@keyframes rune-return {
  from {
    opacity: 0;
  }
}

@keyframes halo-swell {
  40% {
    opacity: 1;
    transform: scale(1.1);
  }
  100% {
    opacity: 0.7;
    transform: scale(0.97);
  }
}

@keyframes wand-flare {
  35% {
    transform: rotate(-9deg) scale(1.08);
    filter: drop-shadow(0 0 18px rgba(var(--accent-rgb), 0.9));
  }
  100% {
    transform: rotate(4deg) scale(1);
    filter: drop-shadow(0 0 12px rgba(var(--accent-rgb), 0.7));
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
