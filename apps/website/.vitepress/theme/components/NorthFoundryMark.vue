<script setup lang="ts">
/**
 * The loose squares around the north arrow, which rise from it like smoke.
 */
const smoke = [
  { x: 4, y: 14, fill: '#5b8fd6' },
  { x: 4, y: 23, fill: '#2f6bc4' },
  { x: 12, y: 2, fill: '#2f6bc4' },
  { x: 12, y: 3, fill: '#5b8fd6' },
  { x: 17, y: 1, fill: '#2f6bc4' },
  { x: 17, y: 4, fill: '#1b4a92' },
  { x: 19, y: 5, fill: '#2f6bc4' },
  { x: 20, y: 5, fill: '#8cc8ff' },
  { x: 20, y: 7, fill: '#5b8fd6' },
  { x: 23, y: 11, fill: '#8cc8ff' },
  { x: 26, y: 13, fill: '#8cc8ff' },
  { x: 26, y: 20, fill: '#5b8fd6' },
]

/**
 * Seconds one square takes to rise and fade.
 */
const duration = 3.6
</script>

<template>
  <svg viewBox="0 0 32 32" width="32" height="32" shape-rendering="crispEdges" aria-hidden="true">
    <path fill="#c9e4ff" d="M15 2h1v1h-1zM12 8h1v1h-1zM11 10h1v1h-1zM18 10h1v1h-1zM11 11h1v1h-1zM19 12h1v1h-1zM10 13h1v1h-1zM20 15h1v1h-1zM9 17h1v1h-1zM8 18h1v1h-1zM7 20h1v1h-1zM7 21h1v1h-1zM6 23h1v1h-1zM6 24h1v1h-1zM13 25h1v1h-1zM16 25h2v1h-2zM5 26h1v1h-1zM11 26h1v1h-1zM17 26h2v1h-2zM24 26h1v1h-1zM5 27h1v1h-1zM9 27h1v1h-1zM20 27h2v1h-2zM22 28h1v1h-1zM25 28h1v1h-1zM4 29h2v1h-2zM24 29h2v1h-2z" />
    <path fill="#8cc8ff" d="M14 3h2v1h-2zM16 5h1v1h-1zM12 6h2v1h-2zM13 7h1v1h-1zM13 8h2v1h-2zM12 9h2v1h-2zM12 10h1v1h-1zM14 10h1v1h-1zM12 11h2v1h-2zM11 12h4v1h-4zM11 13h3v1h-3zM19 13h1v1h-1zM10 14h1v1h-1zM12 14h3v1h-3zM10 15h4v1h-4zM9 16h2v1h-2zM12 16h3v1h-3zM10 17h4v1h-4zM9 18h6v1h-6zM21 18h1v1h-1zM8 19h8v1h-8zM8 20h5v1h-5zM14 20h1v1h-1zM16 20h1v1h-1zM8 21h4v1h-4zM13 21h5v1h-5zM22 21h1v1h-1zM7 22h4v1h-4zM12 22h1v1h-1zM14 22h5v1h-5zM7 23h3v1h-3zM11 23h9v1h-9zM8 24h1v1h-1zM10 24h1v1h-1zM14 24h6v1h-6zM6 25h2v1h-2zM9 25h1v1h-1zM11 25h1v1h-1zM18 25h4v1h-4zM6 26h1v1h-1zM8 26h1v1h-1zM10 26h1v1h-1zM19 26h3v1h-3zM7 27h2v1h-2zM22 27h2v1h-2zM5 28h3v1h-3zM23 28h1v1h-1z" />
    <path fill="#1b4a92" d="M14 4h1v1h-1zM12 5h1v1h-1zM15 5h1v1h-1zM15 7h1v1h-1zM15 8h1v1h-1zM15 9h2v1h-2zM18 9h1v1h-1zM15 10h1v1h-1zM15 11h1v1h-1zM15 12h1v1h-1zM15 13h1v1h-1zM15 14h1v1h-1zM18 14h1v1h-1zM15 15h1v1h-1zM15 16h1v1h-1zM19 16h1v1h-1zM15 17h1v1h-1zM15 18h1v1h-1zM20 19h1v1h-1zM19 20h1v1h-1zM19 22h1v1h-1zM21 22h1v1h-1zM20 23h1v1h-1zM21 24h2v1h-2zM22 25h2v1h-2z" />
    <path fill="#2f6bc4" d="M15 4h1v1h-1zM15 6h1v1h-1zM11 8h1v1h-1zM16 8h1v1h-1zM11 9h1v1h-1zM17 9h1v1h-1zM16 10h2v1h-2zM16 11h2v1h-2zM16 12h2v1h-2zM9 13h1v1h-1zM16 13h1v1h-1zM18 13h1v1h-1zM16 14h2v1h-2zM16 15h3v1h-3zM16 16h3v1h-3zM16 17h1v1h-1zM18 17h2v1h-2zM16 18h5v1h-5zM16 19h3v1h-3zM17 20h2v1h-2zM20 20h2v1h-2zM18 21h3v1h-3zM20 22h1v1h-1zM22 22h1v1h-1zM21 23h2v1h-2zM23 26h1v1h-1z" />
    <path fill="#5b8fd6" d="M14 5h1v1h-1zM14 6h1v1h-1zM16 6h1v1h-1zM14 7h1v1h-1zM16 7h1v1h-1zM17 8h1v1h-1zM14 9h1v1h-1zM13 10h1v1h-1zM14 11h1v1h-1zM18 11h1v1h-1zM18 12h1v1h-1zM14 13h1v1h-1zM17 13h1v1h-1zM11 14h1v1h-1zM19 14h1v1h-1zM14 15h1v1h-1zM19 15h1v1h-1zM11 16h1v1h-1zM20 16h1v1h-1zM14 17h1v1h-1zM17 17h1v1h-1zM20 17h1v1h-1zM19 19h1v1h-1zM21 19h1v1h-1zM13 20h1v1h-1zM15 20h1v1h-1zM12 21h1v1h-1zM21 21h1v1h-1zM11 22h1v1h-1zM13 22h1v1h-1zM10 23h1v1h-1zM7 24h1v1h-1zM9 24h1v1h-1zM11 24h3v1h-3zM20 24h1v1h-1zM23 24h1v1h-1zM8 25h1v1h-1zM10 25h1v1h-1zM12 25h1v1h-1zM7 26h1v1h-1zM9 26h1v1h-1zM22 26h1v1h-1zM6 27h1v1h-1zM24 27h1v1h-1zM24 28h1v1h-1z" />
    <rect
        v-for="({ x, y, fill }, index) in smoke"
        :key="index"
        :x="x"
        :y="y"
        width="1"
        height="1"
        :fill="fill"
        :style="{
          '--drift': `${((index * 5) % 7) - 3}px`,
          animationDuration: `${duration}s`,
          animationDelay: `${-((index * 0.618) % 1) * duration}s`,
        }"
      />
  </svg>
</template>

<style scoped>
  /* The smoke rises above the drawing. */
  svg {
    overflow: visible;
  }

  /* Whole squares at a time, like the grains of the Sandpost logo. */
  @media (prefers-reduced-motion: no-preference) {
    rect {
      animation: rise linear infinite;
      animation-timing-function: steps(6, end);
    }
  }

  @keyframes rise {
    0% {
      opacity: 1;
      transform: translate(0, 0);
    }

    60% {
      opacity: 0.8;
      transform: translate(calc(var(--drift) / 2), -6px);
    }

    100% {
      opacity: 0;
      transform: translate(var(--drift), -12px);
    }
  }
</style>
