<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { LogEntry } from '@/api/logs'
import { Badge } from '@north-foundry/web-ui/badge'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@north-foundry/web-ui/collapsible'
import FoundText from './FoundText.vue'
import { splitMatches } from './highlight'

const props = defineProps<{
  entry: LogEntry,

  /**
   * Whether to name the source, when entries of both are mixed.
   */
  showSource: boolean,

  /**
   * Text searched for, marked where it appears.
   */
  search: string
}>()
const { t } = useI18n()

/**
 * Only problems stand out by colour; the level is always written.
 */
const variants = { error: 'destructive', warn: 'default', info: 'secondary', debug: 'outline', trace: 'outline' } as const

/**
 * What the user chose for the details; until then they open by themselves when they hold the searched text.
 */
const chosen = ref<boolean | null>(null)
const found = computed(() => splitMatches(props.entry.details, props.search).some((part) => part.found))
const open = computed({ get: () => chosen.value ?? found.value, set: (value) => { chosen.value = value } })

watch(() => props.search, (search) => { if (search.trim()) chosen.value = null })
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
      <span class="min-w-0 truncate font-mono"><FoundText
        :text="entry.target"
        :search="search"
      /></span>
    </div>
    <p class="font-mono text-control wrap-anywhere">
      <FoundText
        :text="entry.message"
        :search="search"
      />
    </p>
    <Collapsible
      v-if="entry.details"
      v-model:open="open"
    >
      <CollapsibleTrigger class="max-md:scroll-mt-48">{{ t('logs.details') }}</CollapsibleTrigger>
      <CollapsibleContent>
        <pre
          class="overflow-x-auto font-mono text-micro"
          tabindex="0"
          role="region"
          :aria-label="t('logs.details')"
        ><FoundText
          :text="entry.details"
          :search="search"
        /></pre>
      </CollapsibleContent>
    </Collapsible>
  </li>
</template>
