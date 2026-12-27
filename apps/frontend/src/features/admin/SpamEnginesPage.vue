<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ShieldIcon } from '@lucide/vue'
import type { SpamEngineDetails } from '@/api/contracts'
import { hasUpdate, isInstalling } from '@/api/spamEngines'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Switch } from '@north-foundry/web-ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHeader } from '@north-foundry/web-ui/table'
import { useSpamEngines } from './useSpamEngines'

const { t } = useI18n()
const client = useSandpostClient()
const router = useRouter()
const { engines, loading, failure, load, replace } = useSpamEngines(client.admin.spam)
const changing = ref<string | null>(null)
const changeError = ref('')

/**
 * Open the settings of an engine.
 */
function open(engine: SpamEngineDetails): void {
  void router.push({ name: 'admin-spam-engine', params: { engine: engine.id } })
}

/**
 * Say in a few words where an engine stands.
 */
function status(engine: SpamEngineDetails): string {
  if (isInstalling(engine)) return t('spam.status.installing')
  if (!engine.installed) return t(engine.available ? 'spam.status.notInstalled' : 'spam.status.unavailable')
  if (hasUpdate(engine)) return t('spam.status.updatable')
  return t(engine.enabled ? 'spam.status.enabled' : 'spam.status.disabled')
}

/**
 * Turn an engine on or off in place.
 */
async function toggle(engine: SpamEngineDetails, enabled: boolean): Promise<void> {
  if (changing.value) return
  changing.value = engine.id
  changeError.value = ''
  try {
    replace(await client.admin.spam.update(engine.id, { enabled, defaultRules: engine.defaultRules }))
  }
  catch (error) {
    changeError.value = describeError(error, t('spam.updateError'))
  }
  finally {
    changing.value = null
  }
}

onMounted(load)
</script>

<template>
  <div class="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
    <div class="flex flex-col gap-1">
      <h1 class="font-redaction text-lg font-semibold tracking-tight">{{ t('spam.title') }}</h1>
      <p class="text-sm text-muted-foreground">{{ t('spam.description') }}</p>
    </div>

    <div
      v-if="loading"
      class="flex flex-col gap-3"
    >
      <Skeleton class="h-12 w-full" />
      <Skeleton class="h-12 w-full" />
    </div>
    <Alert
      v-else-if="failure"
      variant="destructive"
      role="alert"
    >
      <AlertDescription>{{ describeError(failure, t('spam.loadError')) }}</AlertDescription>
      <AlertAction>
        <Button
          variant="outline"
          size="sm"
          @click="load"
        >
          {{ t('spam.retry') }}
        </Button>
      </AlertAction>
    </Alert>
    <Empty
      v-else-if="!engines.length"
      variant="outline"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon"><ShieldIcon /></EmptyMedia>
        <EmptyTitle>{{ t('spam.empty') }}</EmptyTitle>
        <EmptyDescription>{{ t('spam.emptyDescription') }}</EmptyDescription>
      </EmptyHeader>
    </Empty>
    <template v-else>
      <Alert
        v-if="changeError"
        variant="destructive"
        role="alert"
      >
        <AlertDescription>{{ changeError }}</AlertDescription>
      </Alert>
      <Table
        striped
        :aria-label="t('spam.title')"
      >
        <TableHeader>
          <TableRow>
            <TableHead>{{ t('spam.engine') }}</TableHead>
            <TableHead>{{ t('spam.state') }}</TableHead>
            <TableHead class="max-sm:hidden">{{ t('spam.version') }}</TableHead>
            <TableHead class="w-20">{{ t('spam.active') }}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          <TableRow
            v-for="engine in engines"
            :key="engine.id"
            class="cursor-pointer"
            @click="open(engine)"
          >
            <TableRowHeader>
              <button
                type="button"
                class="block w-full truncate rounded-sm text-left outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
                @click.stop="open(engine)"
              >
                {{ engine.name }}
              </button>
            </TableRowHeader>
            <TableCell class="text-muted-foreground">{{ status(engine) }}</TableCell>
            <TableCell class="text-muted-foreground tabular-nums max-sm:hidden">{{ (engine.installed ?? engine.available)?.version }}</TableCell>
            <TableCell @click.stop>
              <Switch
                :model-value="engine.enabled"
                :disabled="!engine.installed || isInstalling(engine) || changing === engine.id"
                :aria-label="t('spam.toggle', { name: engine.name })"
                @update:model-value="toggle(engine, $event)"
              />
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </template>
  </div>
</template>
