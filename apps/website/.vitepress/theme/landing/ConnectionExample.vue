<script setup lang="ts">
import { examples } from '../../data/examples'
</script>

<template>
  <fieldset>
    <legend>Point your application here</legend>
    <template v-for="({ id, label, code }, index) in examples" :key="id">
      <input type="radio" name="example" :id="`example-${id}`" :checked="index === 0" />
      <label :for="`example-${id}`">{{ label }}</label>
      <pre tabindex="0" role="region" :aria-label="`${label} example`"><code>{{ code }}</code></pre>
    </template>
  </fieldset>
</template>

<style scoped>
  fieldset {
    display: flex;
    flex-wrap: wrap;
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }

  legend {
    padding: 0;
    margin-bottom: 0.9rem;
    font-size: 1.375rem;
    font-weight: 650;
    letter-spacing: -0.02em;
  }

  input {
    position: absolute;
    opacity: 0;
    pointer-events: none;
  }

  label {
    order: 1;
    padding: 0.55rem 1.1rem 0.6rem;
    font-weight: 600;
    cursor: pointer;
  }

  label:hover {
    background: var(--gold-light);
  }

  input:checked + label {
    background: var(--night);
    color: var(--white);
  }

  input:focus-visible + label {
    outline: 3px solid var(--night);
    outline-offset: 3px;
  }

  /* As tall as the longest example, so choosing another does not move the page. */
  pre {
    display: none;
    order: 2;
    width: 100%;
    min-height: 25.5rem;
    margin: 0;
    padding: 1.35rem 1.5rem;
    overflow-x: auto;
    background: var(--night);
    color: var(--sky);
    font: 1rem/1.7 ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace;
  }

  input:checked + label + pre {
    display: block;
  }
</style>
