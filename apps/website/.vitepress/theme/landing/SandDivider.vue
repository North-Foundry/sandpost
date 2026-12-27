<script setup lang="ts">
/**
 * A rule between two sections that crumbles into sand at its right end, like the envelope of the logo.
 */
const columns = 96
const rows = 14

/**
 * A repeatable value from zero to one for a square of the drawing.
 */
function noise(x: number, y: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7) * 43758.5453
  return value - Math.floor(value)
}

let squares = ''
for (let x = 0; x < columns; x++) {
  const crumbled = x / columns
  for (let y = 0; y < rows; y++) {
    const kept = y === 0
      ? noise(x, y) > crumbled ** 1.6
      : noise(x, y) < 0.34 * crumbled * (1 - crumbled * 0.55) * (1 - y / rows) ** 1.7
    if (kept) squares += `M${x} ${y}h1v1h-1z`
  }
}
</script>

<template>
  <div class="frame" aria-hidden="true">
    <div class="divider">
      <svg :viewBox="`0 0 ${columns} ${rows}`" shape-rendering="crispEdges"><path :d="squares" /></svg>
    </div>
  </div>
</template>

<style scoped>
  .divider {
    display: flex;
    height: 42px;
    color: var(--night);
  }

  .divider::before {
    content: '';
    flex: 1;
    height: 3px;
    background: currentColor;
  }

  /* Three pixels a square, the size of the dither. */
  svg {
    width: 288px;
    height: 42px;
    fill: currentColor;
  }
</style>
