<template>
  <div class="magic-bg" aria-hidden="true">
    <div class="aurora-layer">
      <div class="aurora a1"></div>
      <div class="aurora a2"></div>
      <div class="aurora a3"></div>
    </div>

    <div class="embers">
      <span
        v-for="(ember, i) in embers"
        :key="i"
        class="ember"
        :style="{
          left: ember.x + '%',
          '--size': ember.size + 'px',
          '--drift': ember.drift + 'vw',
          '--duration': ember.duration + 's',
          '--phase': ember.phase + 's',
        }"
      ></span>
    </div>

    <div class="motes">
      <span
        v-for="(rune, i) in motes"
        :key="rune.id"
        class="mote-wrap"
        :style="{
          left: rune.startX + '%',
          top: rune.startY + '%',
          '--sway-duration': rune.swayDuration + 's',
          '--phase': rune.phase + 's',
        }"
      >
        <span
          class="mote"
          :style="{
            '--mote-duration': rune.duration + 's',
            '--phase': rune.phase + 's',
            '--drift-scale': rune.driftScale,
            '--drift-x-1': rune.driftX1 + 'vw',
            '--drift-y-1': rune.driftY1 + 'vh',
            '--drift-x-2': rune.driftX2 + 'vw',
            '--drift-y-2': rune.driftY2 + 'vh',
            '--drift-x-3': rune.driftX3 + 'vw',
            '--drift-y-3': rune.driftY3 + 'vh',
            '--rotate': rune.rotate + 'deg',
          }"
          @animationiteration="handleMoteIteration(i, $event)"
        >
          <svg viewBox="-1 -1 10 18"><path :d="runePath(rune.char)" /></svg>
        </span>
      </span>
    </div>
  </div>
</template>

<script setup lang="ts">
import { ref } from "vue";
import { DECORATIVE_LETTERS, runePath } from "../utils/runes";

type Mote = {
  id: number;
  char: string;
  startX: number;
  startY: number;
  duration: number;
  swayDuration: number;
  phase: number;
  driftScale: number;
  driftX1: number;
  driftY1: number;
  driftX2: number;
  driftY2: number;
  driftX3: number;
  driftY3: number;
  rotate: number;
};

const runeChars: string[] = [...DECORATIVE_LETTERS];

function randomBetween(a: number, b: number) {
  return a + Math.random() * (b - a);
}

function shuffledRunes(chars: string[]) {
  const pool = [...chars];

  for (let i = pool.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }

  return pool;
}

let nextMoteId = 0;

function pickRuneChar(exclude: string[]) {
  const available = runeChars.filter((char) => !exclude.includes(char));
  const pool = available.length > 0 ? available : runeChars;

  return pool[Math.floor(Math.random() * pool.length)];
}

function createMote(char: string, phase = 0): Mote {
  return {
    id: nextMoteId += 1,
    char,
    startX: randomBetween(6, 90),
    startY: randomBetween(10, 84),
    duration: randomBetween(46, 72),
    swayDuration: randomBetween(18, 28),
    phase,
    driftScale: randomBetween(0.72, 1),
    driftX1: randomBetween(-4, 4),
    driftY1: randomBetween(-5, 5),
    driftX2: randomBetween(-8, 8),
    driftY2: randomBetween(-9, 9),
    driftX3: randomBetween(-12, 12),
    driftY3: randomBetween(-11, 11),
    rotate: randomBetween(-75, 75),
  };
}

function refreshMote(index: number, phase: number) {
  const activeChars = motes.value
    .filter((_, moteIndex) => moteIndex !== index)
    .map((mote) => mote.char);

  motes.value[index] = createMote(pickRuneChar(activeChars), phase);
}

function handleMoteIteration(index: number, event: AnimationEvent) {
  if (event.animationName !== "glyph-drift") {
    return;
  }

  refreshMote(index, 0);
}

/* Sparks rising from a fire somewhere below the page */
const embers = Array.from({ length: 16 }, () => ({
  x: randomBetween(2, 98),
  size: randomBetween(1.5, 3.5),
  drift: randomBetween(-9, 9),
  duration: randomBetween(14, 28),
  phase: randomBetween(-28, 0),
}));

const motes = ref(
  shuffledRunes(runeChars)
    .slice(0, 10)
    .map((char) => createMote(char, randomBetween(-70, 0))),
);
</script>

<style scoped>
.magic-bg {
  position: fixed;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  pointer-events: none;
  background: radial-gradient(
    ellipse at 50% 0%,
    var(--bg-glow) 0%,
    var(--bg) 60%,
    var(--bg-deep) 100%
  );
}

.aurora-layer {
  position: absolute;
  inset: 0;
  overflow: hidden;
  opacity: 0.85;
}

.aurora {
  position: absolute;
  border-radius: 50%;
  will-change: transform, opacity;
}

.a1 {
  width: 72vw;
  height: 52vh;
  top: -1%;
  left: -21%;
  opacity: 0.38;
  background: radial-gradient(
    ellipse closest-side,
    rgba(var(--accent2-rgb), 0.34) 0%,
    rgba(var(--accent2-rgb), 0.16) 40%,
    rgba(var(--accent2-rgb), 0.05) 70%,
    transparent 100%
  );
  animation: aurora-drift-1 25s ease-in-out infinite alternate;
}

.a2 {
  width: 67vw;
  height: 47vh;
  top: 39%;
  right: -26%;
  opacity: 0.32;
  background: radial-gradient(
    ellipse closest-side,
    rgba(var(--accent-rgb), 0.28) 0%,
    rgba(var(--accent-rgb), 0.12) 40%,
    rgba(var(--accent2-rgb), 0.04) 70%,
    transparent 100%
  );
  animation: aurora-drift-2 30s ease-in-out infinite alternate;
}

.a3 {
  width: 62vw;
  height: 42vh;
  bottom: -6%;
  left: 9%;
  opacity: 0.28;
  background: radial-gradient(
    ellipse closest-side,
    rgba(var(--accent2-rgb), 0.28) 0%,
    rgba(var(--accent2-rgb), 0.12) 40%,
    rgba(var(--accent2-rgb), 0.04) 70%,
    transparent 100%
  );
  animation: aurora-drift-3 22s ease-in-out infinite alternate;
}

@keyframes aurora-drift-1 {
  0% {
    transform: translate(0, 0) scale(1);
    opacity: 0.3;
  }
  50% {
    transform: translate(15vw, 8vh) scale(1.2);
    opacity: 0.5;
  }
  100% {
    transform: translate(5vw, -5vh) scale(0.9);
    opacity: 0.25;
  }
}

@keyframes aurora-drift-2 {
  0% {
    transform: translate(0, 0) scale(1);
    opacity: 0.25;
  }
  50% {
    transform: translate(-12vw, -10vh) scale(1.15);
    opacity: 0.45;
  }
  100% {
    transform: translate(-5vw, 5vh) scale(0.95);
    opacity: 0.2;
  }
}

@keyframes aurora-drift-3 {
  0% {
    transform: translate(0, 0) scale(1);
    opacity: 0.2;
  }
  50% {
    transform: translate(10vw, -6vh) scale(1.3);
    opacity: 0.4;
  }
  100% {
    transform: translate(-8vw, 3vh) scale(0.85);
    opacity: 0.15;
  }
}

.ember {
  position: absolute;
  bottom: -2vh;
  width: var(--size);
  height: var(--size);
  border-radius: 50%;
  background: var(--accent-bright);
  box-shadow: 0 0 calc(var(--size) * 3) var(--accent);
  opacity: 0;
  animation: ember-rise var(--duration) linear var(--phase) infinite;
  will-change: transform, opacity;
}

@keyframes ember-rise {
  0% {
    opacity: 0;
    transform: translate3d(0, 0, 0);
  }
  12% {
    opacity: 0.75;
  }
  30% {
    opacity: 0.3;
    transform: translate3d(var(--drift), -26vh, 0);
  }
  45% {
    opacity: 0.8;
  }
  62% {
    opacity: 0.25;
    transform: translate3d(calc(var(--drift) * -0.4), -54vh, 0);
  }
  75% {
    opacity: 0.55;
  }
  100% {
    opacity: 0;
    transform: translate3d(var(--drift), -88vh, 0);
  }
}

.motes {
  position: absolute;
  inset: 0;
  z-index: 1;
}

.mote-wrap {
  position: absolute;
  animation: glyph-sway var(--sway-duration, 22s) ease-in-out infinite alternate;
  animation-delay: var(--phase, 0s);
  will-change: transform;
}

.mote {
  display: block;
  color: var(--mote-color-a);
  opacity: 0;
  animation: glyph-drift var(--mote-duration, 56s)
    cubic-bezier(0.38, 0.04, 0.18, 1) infinite both;
  animation-delay: var(--phase, 0s);
  will-change: transform, opacity;
}

.mote svg {
  display: block;
  height: clamp(2rem, 3.6vw, 3rem);
  fill: none;
  stroke: currentColor;
  stroke-width: 1.2;
  stroke-linecap: round;
  stroke-linejoin: round;
}

@keyframes glyph-drift {
  0% {
    opacity: 0;
    transform: translate3d(0, 0, 0) scale(0.72) rotate(0deg);
  }
  14% {
    opacity: 0.06;
  }
  28% {
    opacity: 0.2;
    transform: translate3d(
        calc(var(--drift-x-1) * var(--drift-scale, 1)),
        calc(var(--drift-y-1) * var(--drift-scale, 1)),
        0
      )
      scale(0.94)
      rotate(calc(var(--rotate) * 0.22));
  }
  47% {
    opacity: 0.12;
    transform: translate3d(
        calc(var(--drift-x-1) * 0.55 * var(--drift-scale, 1)),
        calc(var(--drift-y-1) * 1.25 * var(--drift-scale, 1)),
        0
      )
      scale(1.02) rotate(calc(var(--rotate) * 0.45));
  }
  63% {
    opacity: 0.26;
    transform: translate3d(
        calc(var(--drift-x-2) * var(--drift-scale, 1)),
        calc(var(--drift-y-2) * var(--drift-scale, 1)),
        0
      )
      scale(1.08)
      rotate(calc(var(--rotate) * 0.72));
  }
  82% {
    opacity: 0.1;
    transform: translate3d(
        calc(var(--drift-x-3) * var(--drift-scale, 1)),
        calc(var(--drift-y-3) * var(--drift-scale, 1)),
        0
      )
      scale(0.96)
      rotate(var(--rotate));
  }
  100% {
    opacity: 0;
    transform: translate3d(
        calc(var(--drift-x-3) * 1.15 * var(--drift-scale, 1)),
        calc(var(--drift-y-3) * 1.15 * var(--drift-scale, 1)),
        0
      )
      scale(0.72) rotate(calc(var(--rotate) * 1.2));
  }
}

@keyframes glyph-sway {
  0% {
    transform: translate3d(-0.4vw, -0.3vh, 0);
  }
  50% {
    transform: translate3d(0.45vw, 0.5vh, 0);
  }
  100% {
    transform: translate3d(-0.2vw, 0.25vh, 0);
  }
}

@media (prefers-reduced-motion: reduce) {
  .mote {
    opacity: 0.14;
  }
}
</style>
