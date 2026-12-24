<template>
  <svg ref="skyRef" class="rune-flight" aria-hidden="true">
    <path
      v-for="(rune, i) in circle.runes"
      :key="i"
      class="rune-flight__rune"
      :d="rune.d"
    />
  </svg>
</template>

<script setup lang="ts">
import { onMounted, ref } from "vue";
import {
  FLIGHT_MS,
  MERGE_MS,
  SWEEP_MS,
  flightKeyframes,
  letterPose,
  poseTransform,
  sharedLanding,
} from "../utils/runeFlight";
import type { CircleSnapshot, Pose } from "../utils/runeFlight";
import { runeLandings } from "../utils/runes";

const props = defineProps<{
  /** The scan circle the runes leave from. */
  circle: CircleSnapshot;
}>();

const skyRef = ref<SVGSVGElement | null>(null);

/* The runes scroll with the page, so everything is kept relative to the svg. */
function toLocal<T extends { x: number; y: number }>(point: T): T {
  const sky = skyRef.value!.getBoundingClientRect();
  return { ...point, x: point.x - sky.left, y: point.y - sky.top };
}

let origins: Pose[] = [];
let centre = { x: 0, y: 0 };

onMounted(() => {
  centre = toLocal(props.circle);
  origins = props.circle.runes.map(toLocal);
  runeElements().forEach((element, i) => {
    element.style.transform = poseTransform(origins[i]);
  });
});

function runeElements() {
  return [
    ...skyRef.value!.querySelectorAll<SVGPathElement>(".rune-flight__rune"),
  ];
}

/**
 * Sends the runes to their letters in `text` and writes the name in as they
 * land. Characters without a rune are simply written in with the rest.
 *
 * @param line - The element that paints the name.
 * @param text - The name itself, inside `line`.
 */
function fly(line: HTMLElement, text: Text) {
  const left = text.data.length - text.data.trimStart().length;
  const offsets = runeLandings(text.data.trim(), props.circle.wordLength);
  const landings = offsets.map((offset) => letterPose(text, left + offset));
  const range = document.createRange();
  range.selectNodeContents(text);
  const name = range.getBoundingClientRect();

  const sharing = props.circle.runes.length / Math.max(1, new Set(offsets).size);
  const landed = new Map<number, number>();

  runeElements().forEach((element, i) => {
    const { letter } = props.circle.runes[i];
    const landing = letter === null ? null : landings[letter];
    const from = origins[i];
    if (letter === null || !landing) {
      const drift = {
        ...from,
        x: from.x + (from.x - centre.x) * 0.1,
        y: from.y + (from.y - centre.y) * 0.1,
      };
      element.animate(
        [
          { transform: poseTransform(from), opacity: 1 },
          { transform: poseTransform(drift), opacity: 0 },
        ],
        { duration: 500, easing: "ease-out", fill: "forwards" },
      );
      return;
    }
    const rank = landed.get(offsets[letter]) ?? 0;
    landed.set(offsets[letter], rank + 1);
    const along = name.width > 0 ? (landing.x - name.left) / name.width : 0;
    element.animate(flightKeyframes(from, toLocal(sharedLanding(landing, rank)), centre), {
      duration: FLIGHT_MS,
      delay: Math.max(0, along * SWEEP_MS) + (rank / sharing) * MERGE_MS,
      fill: "both",
    });
  });

  writeName(line, name);
}

/** Uncovers the name from left to right, in step with the landings. */
function writeName(line: HTMLElement, name: DOMRect) {
  const box = line.getBoundingClientRect();
  const soft = Math.max(24, name.width * 0.14);
  const start = name.left - box.left - soft;
  const end = name.right - box.left + soft;
  const mask = {
    maskImage: `linear-gradient(90deg, #000 calc(50% - ${soft}px), transparent calc(50% + ${soft}px))`,
    maskSize: `${box.width * 2}px 100%`,
    maskRepeat: "no-repeat",
  };
  const timing = { delay: FLIGHT_MS * 0.88, duration: SWEEP_MS + 120 };
  line.animate(
    [
      { ...mask, maskPosition: `${start - box.width}px 0` },
      { ...mask, maskPosition: `${end - box.width}px 0` },
    ],
    { ...timing, fill: "backwards" },
  );
  line.animate(
    [
      { filter: "brightness(1.2) drop-shadow(0 0 14px rgba(var(--accent-rgb), 0.8))" },
      { filter: "brightness(1) drop-shadow(0 0 0 rgba(var(--accent-rgb), 0))" },
    ],
    { delay: timing.delay, duration: 1500, easing: "ease-out", fill: "backwards" },
  );
}

defineExpose({ fly });
</script>

<style scoped>
.rune-flight {
  position: absolute;
  top: 0;
  left: 0;
  width: 1px;
  height: 1px;
  overflow: visible;
  pointer-events: none;
  z-index: 3;
  fill: none;
  stroke: var(--accent-bright);
  stroke-width: 1.8;
  stroke-linecap: round;
  stroke-linejoin: round;
}

.rune-flight__rune {
  transform-origin: 0 0;
}
</style>
