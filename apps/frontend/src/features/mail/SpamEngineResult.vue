<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { onUnmounted, ref } from 'vue'
import { RotateCwIcon, TriangleAlertIcon } from '@lucide/vue'
import type { ActiveSpamEngine, SpamCheck } from '@/api/contracts'
import { engineLabel } from '@/api/spamEngines'
import { useSandpostClient } from '@/runtime/client'
import { Badge } from '@north-foundry/web-ui/badge'
import { Button } from '@north-foundry/web-ui/button'
import { Collapsible, CollapsibleContent } from '@north-foundry/web-ui/collapsible'
import { Spinner } from '@north-foundry/web-ui/spinner'
import SpamReport from './SpamReport.vue'

const props = defineProps<{ messageId: string, engine: ActiveSpamEngine }>()
const { t } = useI18n()
const client = useSandpostClient()

const check = ref<SpamCheck | null>(null)
const state = ref<'checking' | 'done' | 'failed'>('checking')
let closed = false

/**
 * Check the message with this engine alone, so a slow or broken one holds back no other. Nothing is
 * kept between visits, because the user's rules may have changed.
 */
async function load(): Promise<void> {
  state.value = 'checking'
  try {
    const loaded = await client.messages.spamCheck(props.messageId, props.engine.id)
    if (closed) return
    check.value = loaded
    state.value = 'done'
  }
  catch {
    if (!closed) state.value = 'failed'
  }
}

void load()
onUnmounted(() => { closed = true })
</script>

<template>
  <section
    class="rounded border"
    :aria-label="t('mail.spam.resultLabel', { engine: engineLabel(engine) })"
    :aria-busy="state === 'checking'"
  >
    <div class="relative flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 px-4 py-2 text-control">
      <h3 class="font-medium">{{ engine.name }}</h3>
      <span class="text-muted-foreground tabular-nums">{{ engine.version }}</span>
      <Badge
        v-if="check?.engine.customRules"
        variant="secondary"
      >
        {{ t('mail.spam.customRules') }}
      </Badge>
      <Badge
        v-if="check && !check.engine.defaultRules"
        variant="secondary"
      >
        {{ t('mail.spam.withoutDefaultRules') }}
      </Badge>
      <!-- Always present, so screen readers hear when the check starts. -->
      <span
        role="status"
        class="sr-only"
      >{{ state === 'checking' ? t('mail.spam.checking') : '' }}</span>
      <span
        v-if="state === 'checking'"
        aria-hidden="true"
        class="ml-auto flex items-center gap-2 text-muted-foreground"
      ><Spinner />{{ t('mail.spam.checking') }}</span>
      <div
        v-else-if="state === 'failed'"
        class="flex w-full items-center gap-2"
      >
        <TriangleAlertIcon
          class="size-4 shrink-0 text-destructive"
          aria-hidden="true"
        />
        <span
          role="alert"
          class="min-w-0 flex-1 text-destructive"
        >{{ t('mail.spam.failed', { engine: engineLabel(engine) }) }}</span>
        <Button
          variant="outline"
          size="xs"
          @click="load"
        >
          <RotateCwIcon />{{ t('mail.detail.retry') }}
        </Button>
      </div>
    </div>
    <Collapsible :open="state === 'done'">
      <CollapsibleContent>
        <SpamReport
          v-if="check"
          :engine="check.engine"
          :report="check.report"
        />
      </CollapsibleContent>
    </Collapsible>
  </section>
</template>
