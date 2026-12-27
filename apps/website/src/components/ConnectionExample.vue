<script setup lang="ts">
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@north-foundry/web-ui/tabs'
import { examples } from '../data/examples'
</script>

<template>
  <div class="min-w-0">
    <h3 id="example-title" class="mb-3 text-heading font-semibold tracking-snug">Point your application here</h3>
    <Tabs :default-value="examples[0]!.id" variant="lift" class="gap-0">
      <TabsList class="mb-0 px-0" aria-labelledby="example-title">
        <TabsTrigger v-for="{ id, label } in examples" :key="id" :value="id" class="px-4 py-2">{{ label }}</TabsTrigger>
      </TabsList>
      <!-- As tall as the longest example, so choosing another does not move the page. -->
      <TabsContent
        v-for="{ id, code } in examples"
        :key="id"
        :value="id"
        class="min-h-104 bg-code p-0 text-code-foreground"
      >
        <pre class="overflow-x-auto px-6 py-5 text-caption leading-relaxed"><code>{{ code }}</code></pre>
      </TabsContent>
    </Tabs>
  </div>
</template>
