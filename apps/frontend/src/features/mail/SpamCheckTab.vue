<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { RotateCwIcon, ShieldIcon } from '@lucide/vue'
import type { ActiveSpamEngine } from '@/api/contracts'
import { useWorkspace } from '@/features/shell/workspace'
import { useSandpostClient } from '@/runtime/client'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { Empty, EmptyContent, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import SpamEngineResult from './SpamEngineResult.vue'

const props = defineProps<{ messageId: string }>()
const { t } = useI18n()
const client = useSandpostClient()
const { canAdminister } = useWorkspace()

const engines = ref<ActiveSpamEngine[] | null>(null)
const failed = ref(false)
let request = 0

/**
 * Find which engines check the current message, ignoring answers for messages no longer shown.
 */
async function load(): Promise<void> {
  const current = ++request
  failed.value = false
  engines.value = null
  try {
    const loaded = await client.messages.spamEngines(props.messageId)
    if (current === request) engines.value = loaded
  }
  catch {
    if (current === request) failed.value = true
  }
}

watch(() => props.messageId, load, { immediate: true })
</script>

<template>
  <div
    class="flex flex-col gap-4"
    :aria-busy="!engines && !failed"
  >
    <Alert
      v-if="failed"
      variant="destructive"
      role="alert"
    >
      <AlertDescription>{{ t('mail.spam.loadFailed') }}</AlertDescription>
      <AlertAction>
        <Button
          variant="outline"
          size="xs"
          @click="load"
        >
          <RotateCwIcon />{{ t('mail.detail.retry') }}
        </Button>
      </AlertAction>
    </Alert>
    <Skeleton
      v-else-if="!engines"
      class="h-12 w-full"
    />
    <template v-else-if="engines.length">
      <SpamEngineResult
        v-for="engine in engines"
        :key="`${messageId}:${engine.id}`"
        :message-id="messageId"
        :engine="engine"
      />
      <p class="text-micro text-muted-foreground">{{ t('mail.spam.environmentNote') }}</p>
    </template>
    <Empty
      v-else
      size="sm"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon"><ShieldIcon /></EmptyMedia>
        <EmptyTitle>{{ t('mail.spam.noEngineTitle') }}</EmptyTitle>
        <EmptyDescription v-if="canAdminister">{{ t('mail.spam.noEngineDescription') }}</EmptyDescription>
      </EmptyHeader>
      <EmptyContent v-if="canAdminister">
        <Button as-child>
          <RouterLink :to="{ name: 'admin-spam' }">{{ t('mail.spam.chooseEngine') }}</RouterLink>
        </Button>
      </EmptyContent>
    </Empty>
  </div>
</template>
