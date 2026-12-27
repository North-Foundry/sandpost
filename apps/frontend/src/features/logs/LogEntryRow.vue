<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import type { LogEntry } from '@/api/logs'
import { Badge } from '@north-foundry/web-ui/badge'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@north-foundry/web-ui/collapsible'

defineProps<{
  entry: LogEntry,

  /**
   * Whether to name the source, when entries of both are mixed.
   */
  showSource: boolean
}>()
const { t } = useI18n()

/**
 * Only problems stand out by colour; the level is always written.
 */
const variants = { error: 'destructive', warn: 'default', info: 'secondary', debug: 'outline', trace: 'outline' } as const
</script>

<template>
  <li class="flex flex-col gap-1 px-3 py-2">
    <div class="flex flex-wrap items-center gap-2 text-micro text-muted-foreground">
      <time
        class="font-mono tabular-nums"
        :datetime="entry.time"
        :title="entry.time"
      >{{ entry.time.slice(11, 23) }}</time>
      <Badge :variant="variants[entry.level]">{{ entry.level.toUpperCase() }}</Badge>
      <span v-if="showSource">{{ t(`logs.source.${entry.source}`) }}</span>
      <span class="min-w-0 truncate font-mono">{{ entry.target }}</span>
    </div>
    <p class="font-mono text-control wrap-anywhere">{{ entry.message }}</p>
    <Collapsible v-if="entry.details">
      <CollapsibleTrigger>{{ t('logs.details') }}</CollapsibleTrigger>
      <CollapsibleContent>
        <pre
          class="overflow-x-auto font-mono text-micro"
          tabindex="0"
          role="region"
          :aria-label="t('logs.details')"
        >{{ entry.details }}</pre>
      </CollapsibleContent>
    </Collapsible>
  </li>
</template>
