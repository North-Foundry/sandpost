<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { ShieldIcon, Trash2Icon } from '@lucide/vue'
import type { SpamEngineDetails } from '@/api/contracts'
import { engineLabel, hasUpdate, isInstalling } from '@/api/spamEngines'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Switch } from '@north-foundry/web-ui/switch'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow, TableRowHeader } from '@north-foundry/web-ui/table'
import SpamRemoveDialog from './SpamRemoveDialog.vue'
import { useSpamEngines } from './useSpamEngines'

const { t } = useI18n()
const client = useSandpostClient()
const router = useRouter()
const { engines, loading, failure, load, replace } = useSpamEngines(client.admin.spam)
const changing = ref<string | null>(null)
const changeError = ref('')

/**
 * The engine whose removal waits for a confirmation; it stays while the dialog closes.
 */
const removed = ref<SpamEngineDetails | null>(null)
const removing = ref(false)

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
  if (!engine.version) return t(engine.versions.some(({ available }) => available) ? 'spam.status.notInstalled' : 'spam.status.unavailable')
  if (hasUpdate(engine)) return t('spam.status.updatable')
  return t(engine.enabled ? 'spam.status.enabled' : 'spam.status.disabled')
}

/**
 * Apply one change to an engine, unless another is still running.
 */
async function change(engine: SpamEngineDetails, request: () => Promise<SpamEngineDetails>, message: string): Promise<void> {
  if (changing.value) return
  changing.value = engine.id
  changeError.value = ''
  try {
    replace(await request())
  }
  catch (error) {
    changeError.value = describeError(error, message)
  }
  finally {
    changing.value = null
  }
}

/**
 * Turn an engine on or off in place.
 */
const toggle = (engine: SpamEngineDetails, enabled: boolean): Promise<void> => change(engine, () => (
  client.admin.spam.update(engine.id, { enabled, defaultRules: engine.defaultRules })
), t('spam.updateError'))

/**
 * Ask before deleting an engine.
 */
function confirmRemoval(engine: SpamEngineDetails): void {
  removed.value = engine
  removing.value = true
}

/**
 * Delete the engine after the confirmation.
 */
async function remove(): Promise<void> {
  const engine = removed.value
  if (!engine) return
  await change(engine, () => client.admin.spam.remove(engine.id), t('spam.removeError'))
  removing.value = false
}

onMounted(load)
</script>

<template>
  <div class="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
    <div class="flex flex-col gap-1">
      <h1 class="font-redaction text-heading font-semibold tracking-tight">{{ t('spam.title') }}</h1>
      <p class="text-control text-muted-foreground">{{ t('spam.description') }}</p>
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
            <TableHead>{{ t('spam.version') }}</TableHead>
            <TableHead>{{ t('spam.state') }}</TableHead>
            <TableHead class="w-20">{{ t('spam.active') }}</TableHead>
            <TableHead class="w-12"><span class="sr-only">{{ t('spam.remove') }}</span></TableHead>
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
                :aria-label="engineLabel(engine)"
                @click.stop="open(engine)"
              >
                {{ engine.name }}
              </button>
            </TableRowHeader>
            <TableCell class="text-muted-foreground tabular-nums">{{ engine.version ?? '–' }}</TableCell>
            <TableCell class="text-muted-foreground">{{ status(engine) }}</TableCell>
            <TableCell @click.stop>
              <Switch
                :model-value="engine.enabled"
                :disabled="!engine.version || changing === engine.id"
                :aria-label="t('spam.toggle', { name: engine.name })"
                @update:model-value="toggle(engine, $event)"
              />
            </TableCell>
            <TableCell @click.stop>
              <Button
                variant="ghost"
                size="icon-sm"
                :disabled="!engine.version || isInstalling(engine) || changing === engine.id"
                :aria-label="t('spam.removeEngine', { name: engine.name })"
                :title="t('spam.removeEngine', { name: engine.name })"
                @click="confirmRemoval(engine)"
              >
                <Trash2Icon />
              </Button>
            </TableCell>
          </TableRow>
        </TableBody>
      </Table>
    </template>

    <SpamRemoveDialog
      v-model:open="removing"
      :name="removed?.name ?? ''"
      :description="t('spam.removeDescription')"
      :busy="changing !== null"
      @remove="remove"
    />
  </div>
</template>
