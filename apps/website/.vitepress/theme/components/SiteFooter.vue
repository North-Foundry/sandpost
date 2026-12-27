<script setup lang="ts">
import { links } from '../../data/links'
import NorthFoundryMark from './NorthFoundryMark.vue'
import SandpostLogo from './SandpostLogo.vue'
</script>

<template>
  <footer class="site-footer" data-surface="gold">
    <div class="inner">
      <SandpostLogo />
      <nav aria-label="Footer">
        <a :href="links.repository">GitHub</a>
        <a :href="links.license">MIT License</a>
        <a class="maker" :href="links.northFoundry">Built by North Foundry<NorthFoundryMark /></a>
      </nav>
    </div>
  </footer>
</template>

<style scoped>
.site-footer {
  position: relative;
  padding-block: 1.5rem 2rem;
  background: var(--gold);
  color: var(--night);
  font: 1.125rem/1.5 var(--text);
}

.inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem 2rem;
  width: 100%;
  max-width: 90rem;
  margin-inline: auto;
  padding-inline: var(--gutter);
}

nav {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 2rem;
}

a {
  color: inherit;
  text-decoration: underline;
  text-decoration-color: transparent;
  text-decoration-thickness: 2px;
  text-underline-offset: 0.35em;
  transition: text-decoration-color 140ms;
}

a:hover {
  text-decoration-color: currentColor;
}

a:focus-visible {
  outline: 3px solid currentColor;
  outline-offset: 4px;
}

.maker {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
}

@media (prefers-reduced-motion: reduce) {
  a {
    transition: none;
  }
}
</style>
