<template>
  <Transition name="wand-appear">
    <div v-if="metadata" class="wand-info-card glass-card">
      <div class="name-circle">
        <MagicScanCircle settled :name="metadata.name" />
      </div>
      <div class="ornament ornament-top-left" aria-hidden="true"></div>
      <div class="ornament ornament-top-right" aria-hidden="true"></div>
      <div class="ornament ornament-bottom-left" aria-hidden="true"></div>
      <div class="ornament ornament-bottom-right" aria-hidden="true"></div>
      <div class="sparkle-cascade" aria-hidden="true">
        <span class="sp" style="--sx: -30px; --sy: -45px; --d: 0s"
          >&#10022;</span
        >
        <span class="sp" style="--sx: 35px; --sy: -40px; --d: 0.12s"
          >&#10038;</span
        >
        <span class="sp" style="--sx: -20px; --sy: -55px; --d: 0.25s"
          >&#10047;</span
        >
        <span class="sp" style="--sx: 25px; --sy: -50px; --d: 0.08s"
          >&#10022;</span
        >
        <span class="sp" style="--sx: -40px; --sy: -35px; --d: 0.2s"
          >&#10038;</span
        >
        <span class="sp" style="--sx: 40px; --sy: -48px; --d: 0.16s"
          >&#10047;</span
        >
      </div>
      <div class="wand-details">
        <div ref="ownerSectionRef" class="owner-section">
          <p class="detail-label">{{ t('wand.owner') }}</p>
          <p
            ref="ownerNameRef"
            class="owner-name"
            :style="ownerNameStyle"
          >
            <span ref="ownerNameTextRef" class="owner-name-text">
              {{ metadata.name }}
            </span>
          </p>
        </div>
        <div class="divider"></div>
        <div class="year-section">
          <p class="detail-label">{{ t('wand.crafted') }}</p>
          <p class="year-value">{{ metadata.creationYear }}</p>
        </div>
      </div>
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
  ownerNamePreset,
} from "../composables/useOwnerName";
import MagicScanCircle from "./MagicScanCircle.vue";

const { t } = useI18n();

interface Props {
  metadata: {
    name: string;
    creationYear: number;
  } | null;
}

const props = defineProps<Props>();
const ownerSectionRef = ref<HTMLElement | null>(null);
const ownerNameRef = ref<HTMLElement | null>(null);
const ownerNameTextRef = ref<HTMLElement | null>(null);
const INITIAL_FONT_SIZE_REM = 4.5;
const fittedOwnerFontSize = ref(`${INITIAL_FONT_SIZE_REM}rem`);
const fittedOwnerLetterSpacing = ref("0.015em");

let currentFontSizeRem = INITIAL_FONT_SIZE_REM;
let lastObservedWidth = 0;
let ownerResizeObserver: ResizeObserver | null = null;

/** The browser loads the script font only once a name uses it. */
async function loadOwnerFont() {
  if (!("fonts" in document)) return;
  try {
    await document.fonts.load('1rem "Magical"', props.metadata?.name);
  } catch {
    // The fallback font still gets fitted.
  }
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
  await loadOwnerFont();
  await nextTick();
  lastObservedWidth = Math.round(ownerSectionRef.value?.clientWidth ?? 0);
  fitOwnerName();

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
.wand-info-card {
  margin: 1rem;
  padding: 1.35rem 1.25rem 1rem;
  border-color: var(--accent-border);
  position: relative;
  overflow: visible;
  animation: reveal-up 0.4s ease;
}

/* Magical gradient border glow */
.wand-info-card::before {
  content: "";
  position: absolute;
  inset: -1px;
  border-radius: 16px;
  padding: 1px;
  background: linear-gradient(
    135deg,
    rgba(212, 168, 67, 0.4),
    rgba(var(--accent2-rgb), 0.2),
    rgba(212, 168, 67, 0.1)
  );
  mask:
    linear-gradient(#fff 0 0) content-box,
    linear-gradient(#fff 0 0);
  mask-composite: exclude;
  -webkit-mask:
    linear-gradient(#fff 0 0) content-box,
    linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  pointer-events: none;
  animation: border-glow 3s ease-in-out infinite;
}

.wand-info-card::after {
  content: "";
  position: absolute;
  inset: 0.55rem;
  border-radius: 12px;
  border: 1px solid rgba(212, 168, 67, 0.12);
  pointer-events: none;
}

.ornament {
  position: absolute;
  width: 2.8rem;
  height: 2.8rem;
  pointer-events: none;
  opacity: 0.85;
}

.ornament::before,
.ornament::after {
  content: "";
  position: absolute;
  border-color: rgba(230, 190, 90, 0.48);
  filter: drop-shadow(0 0 8px rgba(212, 168, 67, 0.12));
}

.ornament::before {
  inset: 0;
  border-style: solid;
}

.ornament::after {
  width: 0.45rem;
  height: 0.45rem;
  border: 1px solid rgba(236, 198, 92, 0.4);
  border-radius: 999px;
}

.ornament-top-left {
  top: 0.5rem;
  left: 0.5rem;
}

.ornament-top-left::before {
  border-width: 1px 0 0 1px;
  border-top-left-radius: 1.1rem;
}

.ornament-top-left::after {
  top: 0.2rem;
  left: 0.2rem;
}

.ornament-top-right {
  top: 0.5rem;
  right: 0.5rem;
}

.ornament-top-right::before {
  border-width: 1px 1px 0 0;
  border-top-right-radius: 1.1rem;
}

.ornament-top-right::after {
  top: 0.2rem;
  right: 0.2rem;
}

.ornament-bottom-left {
  bottom: 0.5rem;
  left: 0.5rem;
}

.ornament-bottom-left::before {
  border-width: 0 0 1px 1px;
  border-bottom-left-radius: 1.1rem;
}

.ornament-bottom-left::after {
  bottom: 0.2rem;
  left: 0.2rem;
}

.ornament-bottom-right {
  right: 0.5rem;
  bottom: 0.5rem;
}

.ornament-bottom-right::before {
  border-width: 0 1px 1px 0;
  border-bottom-right-radius: 1.1rem;
}

.ornament-bottom-right::after {
  right: 0.2rem;
  bottom: 0.2rem;
}

/* The child's own circle: their name in runes, behind their name */
.name-circle {
  position: absolute;
  inset: 0;
  overflow: hidden;
  border-radius: inherit;
  display: grid;
  place-items: center;
  opacity: 0.5;
  mask: radial-gradient(ellipse at center, #0005 30%, #000 75%);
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
  animation: owner-name-reveal 0.8s ease 0.2s both;
  background: var(--gradient-gold);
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

.divider {
  width: 100%;
  height: 1px;
  margin-top: -0.12rem;
  background: linear-gradient(
    90deg,
    transparent,
    rgba(212, 168, 67, 0.32) 18%,
    rgba(236, 198, 92, 0.58) 50%,
    rgba(212, 168, 67, 0.32) 82%,
    transparent
  );
  box-shadow: 0 0 10px rgba(212, 168, 67, 0.08);
}

@media (max-width: 480px) {
  .wand-info-card {
    margin: 1rem;
    padding: 1.15rem 1rem 0.9rem;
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

/* Sparkle cascade particles */
.sparkle-cascade {
  position: absolute;
  top: 50%;
  left: 50%;
  pointer-events: none;
  z-index: 1;
}

.sp {
  position: absolute;
  font-size: 0.8rem;
  color: var(--accent);
  animation: sparkle-float 1s ease-out forwards;
  animation-delay: var(--d, 0s);
  opacity: 0;
  filter: drop-shadow(0 0 4px rgba(212, 168, 67, 0.6));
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
