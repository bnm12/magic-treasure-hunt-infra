<template>
  <Transition name="wand-appear">
    <div
      v-if="metadata"
      class="wand-info"
      :class="{ 'wand-info--answered': circle }"
    >
      <div class="wand-info-card glass-card">
        <div ref="nameCircleRef" class="name-circle">
          <MagicScanCircle settled :emptied="!!circle" :name="metadata.name" />
        </div>
        <span class="ornate-frame ornate-frame--grand" aria-hidden="true"></span>
        <svg class="crest" viewBox="-60 -14 120 28" aria-hidden="true">
          <path
            class="crest__plate"
            d="M-34 0C-24-1-20-12 0-12C20-12 24-1 34 0C24 1 20 12 0 12C-20 12-24 1-34 0Z"
          />
          <circle class="crest__ring" r="7.5" />
          <path class="crest__star" :d="STAR_PATH" transform="scale(1.7)" />
        </svg>
        <div class="wand-details">
          <div ref="ownerSectionRef" class="owner-section">
            <p class="visually-hidden">{{ t('wand.owner') }}</p>
            <p
              ref="ownerNameRef"
              class="owner-name"
              :class="{ 'owner-name--awaiting': awaitingRunes }"
              :style="ownerNameStyle"
            >
              <span ref="ownerNameTextRef" class="owner-name-text">
                {{ metadata.name }}
              </span>
            </p>
          </div>
          <OrnateRule class="divider" />
          <div class="year-section">
            <span class="detail-label">{{ t('wand.crafted') }}</span>
            <span class="year-value">{{ metadata.creationYear }}</span>
          </div>
        </div>
        <GoldGlints />
      </div>
      <RuneFlight v-if="circle" ref="flightRef" :circle="circle" />
    </div>
  </Transition>
</template>

<script setup lang="ts">
import {
  nextTick,
  onBeforeUnmount,
  onMounted,
  ref,
  watch,
  computed,
} from "vue";
import { useI18n } from "vue-i18n";
import {
  computeFittedFontSizeRem,
  loadOwnerNameFont,
  ownerNamePreset,
} from "../composables/useOwnerName";
import { FLIGHT_MS } from "../utils/runeFlight";
import type { CircleSnapshot } from "../utils/runeFlight";
import MagicScanCircle from "./MagicScanCircle.vue";
import GoldGlints from "./GoldGlints.vue";
import { STAR_PATH } from "./icons/wandShape";
import OrnateRule from "./OrnateRule.vue";
import RuneFlight from "./RuneFlight.vue";

const { t } = useI18n();

interface Props {
  metadata: {
    name: string;
    creationYear: number;
  } | null;
  /** The scan circle that just answered. Its runes fly here and become the name. */
  circle?: CircleSnapshot | null;
}

const props = defineProps<Props>();
const ownerSectionRef = ref<HTMLElement | null>(null);
const ownerNameRef = ref<HTMLElement | null>(null);
const ownerNameTextRef = ref<HTMLElement | null>(null);
const nameCircleRef = ref<HTMLElement | null>(null);
const flightRef = ref<InstanceType<typeof RuneFlight> | null>(null);
const awaitingRunes = ref(!!props.circle);
const INITIAL_FONT_SIZE_REM = 4.5;
const fittedOwnerFontSize = ref(`${INITIAL_FONT_SIZE_REM}rem`);
const fittedOwnerLetterSpacing = ref("0.015em");

let currentFontSizeRem = INITIAL_FONT_SIZE_REM;
let lastObservedWidth = 0;
let ownerResizeObserver: ResizeObserver | null = null;

/** Longest the runes wait for the script font before they fly anyway. */
const FONT_PATIENCE_MS = 1200;

async function loadOwnerFont() {
  await Promise.race([
    loadOwnerNameFont(props.metadata?.name ?? ""),
    new Promise((resolve) => setTimeout(resolve, FONT_PATIENCE_MS)),
  ]);
}

/** Lets the scan circle glide from where it was to its place behind the name. */
function glideCircle(from: CircleSnapshot) {
  const frame = nameCircleRef.value;
  const circle = frame?.firstElementChild;
  if (!frame || !circle) return;
  const box = frame.getBoundingClientRect();
  const home = circle.getBoundingClientRect();
  const dx = from.x - (home.left + home.width / 2);
  const dy = from.y - (home.top + home.height / 2);
  const reach = from.size / 2 + 8;
  const inset = [
    from.y - reach - box.top,
    box.right - from.x - reach,
    box.bottom - from.y - reach,
    from.x - reach - box.left,
  ].map((edge) => `${Math.min(0, edge)}px`);
  const timing: KeyframeAnimationOptions = {
    duration: FLIGHT_MS + 250,
    easing: "cubic-bezier(0.6, 0, 0.2, 1)",
  };
  circle.animate(
    [
      { transform: `translate(${dx}px, ${dy}px) scale(${from.size / home.width})` },
      { transform: "none" },
    ],
    timing,
  );
  frame.animate(
    [
      { clipPath: `inset(${inset.join(" ")} round 0px)`, opacity: 1 },
      { clipPath: "inset(0px 0px 0px 0px round 8px)", opacity: 0.5 },
    ],
    timing,
  );
}

function landRunes() {
  const line = ownerNameRef.value;
  const text = ownerNameTextRef.value?.firstChild;
  if (awaitingRunes.value && line && text instanceof Text) {
    flightRef.value?.fly(line, text);
  }
  awaitingRunes.value = false;
}

function fitOwnerName() {
  const ownerName = ownerNameRef.value;
  const ownerNameText = ownerNameTextRef.value;
  const name = props.metadata?.name?.trim();

  if (!ownerName || !ownerNameText || !name) return;

  const { max, min, spacing } = ownerNamePreset(name.length);
  if (fittedOwnerLetterSpacing.value !== spacing) {
    fittedOwnerLetterSpacing.value = spacing;
    ownerName.style.setProperty("--owner-letter-spacing", spacing);
  }

  const availableWidth = ownerName.getBoundingClientRect().width;
  const renderedWidth = ownerNameText.getBoundingClientRect().width;
  if (availableWidth <= 0 || renderedWidth <= 0) return;

  const nextRem = computeFittedFontSizeRem({
    measuredSizeRem: currentFontSizeRem,
    availableWidth,
    renderedWidth,
    minRem: min,
    maxRem: max,
  });

  if (Math.abs(nextRem - currentFontSizeRem) < 0.01) return;

  currentFontSizeRem = nextRem;
  const formatted = `${nextRem.toFixed(2)}rem`;
  fittedOwnerFontSize.value = formatted;
  ownerName.style.setProperty("--owner-font-size", formatted);
}

const ownerNameStyle = computed(() => ({
  "--owner-font-size": fittedOwnerFontSize.value,
  "--owner-letter-spacing": fittedOwnerLetterSpacing.value,
}));

watch(
  () => props.metadata?.name,
  async () => {
    await loadOwnerFont();
    await nextTick();
    fitOwnerName();
  },
  { immediate: true },
);

function handleWindowResize() {
  const width = Math.round(ownerSectionRef.value?.clientWidth ?? 0);
  if (width <= 0 || width === lastObservedWidth) return;
  lastObservedWidth = width;
  fitOwnerName();
}

onMounted(async () => {
  if (props.circle) glideCircle(props.circle);
  await loadOwnerFont();
  await nextTick();
  lastObservedWidth = Math.round(ownerSectionRef.value?.clientWidth ?? 0);
  fitOwnerName();
  landRunes();

  if (typeof ResizeObserver !== "undefined" && ownerSectionRef.value) {
    ownerResizeObserver = new ResizeObserver((entries) => {
      const width = Math.round(entries[0]?.contentRect.width ?? 0);
      if (width <= 0 || width === lastObservedWidth) return;
      lastObservedWidth = width;
      fitOwnerName();
    });
    ownerResizeObserver.observe(ownerSectionRef.value);
  } else {
    window.addEventListener("resize", handleWindowResize);
  }
});

onBeforeUnmount(() => {
  ownerResizeObserver?.disconnect();
  window.removeEventListener("resize", handleWindowResize);
});
</script>

<style scoped>
.wand-info {
  position: relative;
}

.wand-info-card {
  margin: 1rem;
  padding: 2rem 1.25rem 1.75rem;
  box-shadow:
    var(--shadow),
    0 0 44px rgba(var(--accent-rgb), 0.1);
  border-color: var(--accent-border);
  position: relative;
  overflow: visible;
  animation: reveal-up 0.4s ease;
}

.wand-info-card::after {
  content: none;
}

/* A jewel set into the top of the frame */
.crest {
  position: absolute;
  top: 9px;
  left: 50%;
  width: 116px;
  translate: -50% -50%;
  z-index: 1;
  stroke: var(--accent);
}

.crest__plate {
  fill: var(--bg-surface);
  stroke-width: 1.2;
}

.crest__ring {
  fill: var(--bg-deep);
  stroke-width: 0.8;
}

.crest__star {
  fill: var(--accent-bright);
  stroke: none;
  filter: drop-shadow(0 0 3px rgba(var(--accent-rgb), 0.9));
}

/* The child's own circle: their name in runes, behind their name */
.name-circle {
  position: absolute;
  inset: 0;
  clip-path: inset(0px 0px 0px 0px round 8px);
  display: grid;
  place-items: center;
  opacity: 0.5;
}

.name-circle :deep(.scan-circle__art) {
  mask: radial-gradient(circle, #0005 25%, #000 65%);
}

.wand-details {
  position: relative;
  text-align: center;
  display: grid;
  grid-template-columns: minmax(0, 1fr);
  gap: 0.18rem;
}

.owner-section {
  padding-inline: 0.6rem;
}

.year-section {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 0.5rem;
}

.detail-label {
  margin: 0;
  font-size: 0.65rem;
  font-weight: 700;
  color: var(--text);
  text-transform: uppercase;
  letter-spacing: 1px;
}

.owner-name {
  font-family: var(--script);
  font-size: var(--owner-font-size, 4.5rem);
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  min-height: 11rem;
  font-weight: 400;
  letter-spacing: var(--owner-letter-spacing, 0.015em);
  line-height: 1.04;
  white-space: nowrap;
  text-align: center;
  color: var(--text-h);
  margin: 0;
  animation:
    owner-name-reveal 0.8s ease 0.2s both,
    foil-glint 10s ease-in-out 5s infinite;
  background:
    linear-gradient(
        105deg,
        transparent 46%,
        var(--glint) 50%,
        transparent 54%
      )
      130% 0 / 300% 100% no-repeat,
    var(--gradient-gold);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

.owner-name-text {
  display: inline-block;
  /* the script swings past its own width; keep that inside the gold fill */
  padding-inline: 0.14em;
}

.year-value {
  font-family: var(--heading);
  font-size: 1.35rem;
  font-weight: 600;
  margin: 0;
  text-align: center;
  background: var(--gradient-gold);
  -webkit-background-clip: text;
  background-clip: text;
  -webkit-text-fill-color: transparent;
}

@media (max-width: 480px) {
  .wand-info-card {
    margin: 1rem;
    padding: 1.9rem 1rem 1.6rem;
  }

  .wand-details {
    gap: 0.14rem;
  }

  .owner-name {
    min-height: 9rem;
  }

  .year-value {
    font-size: 1.15rem;
  }

  .owner-name {
    max-width: 100%;
  }
}

/* ─── After a scan ───
   The circle and its runes are already on screen, so the card settles in
   around them instead of arriving as a block. */
.wand-info--answered .wand-info-card {
  animation: card-settle 700ms ease-out 250ms both;
}

.wand-info--answered .ornate-frame,
.wand-info--answered .crest,
.wand-info--answered .detail-label,
.wand-info--answered .divider,
.wand-info--answered .year-value {
  animation: fade-in 700ms ease-out 800ms both;
}

.wand-info--answered .owner-name {
  animation: foil-glint 10s ease-in-out 5s infinite;
}

.owner-name--awaiting {
  opacity: 0;
}

@keyframes card-settle {
  from {
    background-color: transparent;
    border-color: transparent;
    backdrop-filter: none;
  }
}

@keyframes fade-in {
  from {
    opacity: 0;
  }
}

/* Entrance transition */
.wand-appear-enter-active {
  transition: all 0.5s cubic-bezier(0.34, 1.56, 0.64, 1);
}

.wand-appear-leave-active {
  transition: all 0.3s ease;
}

.wand-appear-enter-from {
  opacity: 0;
  transform: scale(0.9) translateY(15px);
}

.wand-appear-leave-to {
  opacity: 0;
  transform: scale(0.95) translateY(-8px);
}

/* Now and then the light runs over the gold leaf */
@keyframes foil-glint {
  0% {
    background-position:
      130% 0,
      0 0;
  }
  22%,
  100% {
    background-position:
      -30% 0,
      0 0;
  }
}

@keyframes owner-name-reveal {
  0% {
    opacity: 0;
    filter: brightness(2) blur(4px);
  }
  60% {
    filter: brightness(1.4) blur(0);
  }
  100% {
    opacity: 1;
    filter: brightness(1) blur(0);
  }
}
</style>
