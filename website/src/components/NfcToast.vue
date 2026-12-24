<template>
  <Transition name="nfc-toast">
    <div
      v-if="visible"
      class="nfc-toast"
      :class="{ writing: isWriting }"
      aria-live="polite"
    >
      <svg class="nfc-toast-icon" viewBox="-4 -4 8 8" aria-hidden="true">
        <path :d="STAR_PATH" />
      </svg>
      {{ status }}
    </div>
  </Transition>
</template>

<script setup lang="ts">
import { STAR_PATH } from "./icons/wandShape";

defineProps<{
  visible: boolean;
  isWriting: boolean;
  status: string;
}>();
</script>

<style scoped>
.nfc-toast {
  position: fixed;
  top: 0.75rem;
  left: 50%;
  transform: translateX(-50%);
  z-index: 200;
  padding: 0.5rem 1.25rem;
  border-radius: 6px;
  background: rgba(var(--bg-rgb), 0.92);
  backdrop-filter: blur(16px);
  border: 1px solid var(--accent-border);
  color: var(--accent);
  font-size: 0.8rem;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 0.4rem;
  box-shadow: var(--double-rule), var(--glow-gold);
  pointer-events: none;
  white-space: nowrap;
}

.nfc-toast.writing {
  border-color: var(--accent2-border);
  color: var(--accent2);
  box-shadow: var(--glow-purple);
  animation: magic-write-pulse 1.5s ease-in-out infinite;
}

.nfc-toast-icon {
  width: 0.9rem;
  height: 0.9rem;
  fill: currentColor;
}

.nfc-toast.writing .nfc-toast-icon {
  animation: sparkle-spin 1.5s linear infinite;
}

.nfc-toast-enter-active {
  transition:
    opacity 0.3s ease,
    transform 0.3s ease;
}

.nfc-toast-leave-active {
  transition:
    opacity 0.5s ease,
    transform 0.5s ease;
}

.nfc-toast-enter-from {
  opacity: 0;
  transform: translateX(-50%) translateY(-10px);
}

.nfc-toast-leave-to {
  opacity: 0;
  transform: translateX(-50%) translateY(-6px);
}
</style>
