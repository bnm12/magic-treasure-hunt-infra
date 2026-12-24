---
description: "Use when creating, editing, or reviewing Vue components in website/."
applyTo: "website/src/**/*.vue"
---

# Vue component conventions

## Separation of concerns

1. Keep one responsibility per component. Split any component that both loads data and renders complex UI.
2. Put NFC, data loading, and derived state in `website/src/composables/`. Components receive props and emit events.
3. Keep container components such as `App.vue` and `HuntView.vue` wiring state to presentational components. Presentational components such as `SpotCard.vue` and `YearSelector.vue` accept props and emit events without calling stores or composables directly.
4. Pass data down with props and send changes up with `defineEmits`. Never mutate props directly.
5. Always use `<script setup lang="ts">` rather than the Options API.

## Block order

Write `.vue` files in this order:

```vue
<template>...</template>

<script setup lang="ts">
...
</script>

<style scoped>
...
</style>
```

## Scoped styles

Read [`docs/reference/visual-language.md`](../../docs/reference/visual-language.md) before changing how a component looks or moves.

1. Always use `<style scoped>` inside components.
2. Keep global styles in `website/src/style.css` only, including CSS custom properties, resets, typography, and shared classes such as `.counter` and `.nfc-input`.
3. Use global CSS variables such as `var(--accent)`, `var(--border)`, and `var(--shadow)` inside scoped styles instead of hardcoded colours. Add a new variable to `style.css` if needed.
4. Put component-specific dark overrides in `@media (prefers-color-scheme: dark)` inside the scoped block.
5. Match the project's responsive breakpoints (`@media (max-width: 1024px)` and `@media (max-width: 600px)`) inside scoped styles.

## TypeScript in components

1. Type props with `defineProps<{...}>()` using an inline interface.
2. Type emits with `defineEmits<{...}>()` using named event syntax.
3. Use `import type` for type-only imports.
4. Compute derived values with `computed()` instead of repeating expressions in templates.

## File naming

- Components: `PascalCase.vue`, such as `SpotCard.vue` and `HuntView.vue`
- Composables: `camelCase.ts` prefixed with `use`, such as `useNfc.ts`
- Utilities: `camelCase.ts`, such as `huntCatalog.ts` and `wandLedgerCodec.ts`
