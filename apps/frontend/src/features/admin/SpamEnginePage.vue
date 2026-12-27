<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ArrowLeftIcon, EllipsisIcon, ListChecksIcon, PackageIcon, ShieldIcon, Trash2Icon } from '@lucide/vue'
import type { SpamEngineDetails } from '@/api/contracts'
import BusyDialog from '@/components/BusyDialog.vue'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { DialogFooter } from '@north-foundry/web-ui/dialog'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger
} from '@north-foundry/web-ui/dropdown-menu'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { Switch } from '@north-foundry/web-ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@north-foundry/web-ui/tabs'
import SpamEnginePackage from './SpamEnginePackage.vue'
import SpamEngineRules from './SpamEngineRules.vue'
import { useInstallationSteps } from './useInstallationSteps'
import { useSpamEngines } from './useSpamEngines'

const { t } = useI18n()
const client = useSandpostClient()
const route = useRoute()
const router = useRouter()
const { engines, loading, failure, load, replace } = useSpamEngines(client.admin.spam)

const current = computed(() => engines.value.find((candidate) => candidate.id === route.params.engine) ?? null)
const { open, step, failure: installFailure, percentage, busy, shown: engine } = useInstallationSteps(current)

/**
 * Page tab: the package, or the rules once it is installed.
 */
const activeTab = computed<'package' | 'rules'>({
  /**
   * Read the tab from the URL, where rules exist only for an installed engine.
   */
  get: () => route.query.tab === 'rules' && engine.value?.installed ? 'rules' : 'package',

  /**
   * Reflect the tab in the URL so reloads and links reopen it.
   */
  set: (tab) => { void router.replace({ query: { ...route.query, tab: tab === 'rules' ? 'rules' : undefined } }) }
})

const changing = ref(false)
const changeError = ref('')
const removing = ref(false)
/**
 * Apply one change to the engine, unless another is still running.
 */
async function change(request: (current: SpamEngineDetails) => Promise<SpamEngineDetails>, message: string): Promise<void> {
  if (!engine.value || changing.value) return
  changing.value = true
  changeError.value = ''
  try {
    replace(await request(engine.value))
  }
  catch (error) {
    changeError.value = describeError(error, message)
  }
  finally {
    changing.value = false
  }
}

/**
 * Download the available package.
 */
const install = (): Promise<void> => change(({ id }) => client.admin.spam.install(id), t('spam.installError'))

/**
 * Turn the engine on or off.
 */
const setEnabled = (enabled: boolean): Promise<void> => change(({ id, defaultRules }) => (
  client.admin.spam.update(id, { enabled, defaultRules })
), t('spam.updateError'))

/**
 * Choose whether the engine's own rules count.
 */
const setDefaultRules = (defaultRules: boolean): Promise<void> => change(({ id, enabled }) => (
  client.admin.spam.update(id, { enabled, defaultRules })
), t('spam.updateError'))

/**
 * Delete the package after the confirmation.
 */
async function remove(): Promise<void> {
  await change(({ id }) => client.admin.spam.remove(id), t('spam.removeError'))
  removing.value = false
}

onMounted(load)
</script>

<template>
  <div class="mx-auto flex max-w-6xl flex-col gap-6 p-4 sm:p-6">
    <Button
      as-child
      variant="ghost"
      size="sm"
      class="self-start"
    >
      <RouterLink :to="{ name: 'admin-spam' }"><ArrowLeftIcon />{{ t('spam.back') }}</RouterLink>
    </Button>

    <div
      v-if="loading"
      class="flex flex-col gap-3"
    >
      <Skeleton class="h-7 w-48" />
      <Skeleton class="h-32 w-full" />
    </div>
    <Alert
      v-else-if="failure && !engine"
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
      v-else-if="!engine"
      variant="outline"
    >
      <EmptyHeader>
        <EmptyMedia variant="icon"><ShieldIcon /></EmptyMedia>
        <EmptyTitle>{{ t('spam.unknown') }}</EmptyTitle>
      </EmptyHeader>
    </Empty>
    <template v-else>
      <div class="flex flex-wrap items-start justify-between gap-3 sm:flex-nowrap">
        <div class="flex flex-col gap-1">
          <h1 class="font-redaction text-lg font-semibold tracking-tight">{{ engine.name }}</h1>
          <p class="text-sm text-muted-foreground">{{ t('spam.engineDescription', { name: engine.name }) }}</p>
        </div>
        <div class="flex items-center gap-3">
          <label
            for="spam-engine-enabled"
            class="text-sm"
          >{{ t('spam.active') }}</label>
          <Switch
            id="spam-engine-enabled"
            :model-value="engine.enabled"
            :disabled="!engine.installed || busy || changing"
            :class="{ 'loading-disabled': engine.installed }"
            @update:model-value="setEnabled"
          />
          <DropdownMenu>
            <DropdownMenuTrigger as-child>
              <Button
                variant="ghost"
                size="icon-sm"
                :aria-label="t('spam.actions', { name: engine.name })"
              >
                <EllipsisIcon />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuGroup>
                <DropdownMenuItem
                  variant="destructive"
                  :disabled="!engine.installed || busy || changing"
                  @select="removing = true"
                >
                  <Trash2Icon />{{ t('spam.removeMenu') }}
                </DropdownMenuItem>
              </DropdownMenuGroup>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <Alert
        v-if="changeError"
        variant="destructive"
        role="alert"
      >
        <AlertDescription>{{ changeError }}</AlertDescription>
      </Alert>

      <Tabs
        v-model="activeTab"
        variant="border"
      >
        <TabsList
          class="shrink-0"
          :aria-label="t('spam.sections')"
        >
          <TabsTrigger value="package"><PackageIcon aria-hidden="true" />{{ t('spam.tab.package') }}</TabsTrigger>
          <TabsTrigger
            value="rules"
            :disabled="!engine.installed"
            :title="engine.installed ? undefined : t('spam.rules.installFirst')"
          >
            <ListChecksIcon aria-hidden="true" />{{ t('spam.tab.rules') }}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="package">
          <SpamEnginePackage
            :engine="engine"
            :open="open"
            :step="step"
            :failure="installFailure"
            :percentage="percentage"
            :busy="busy"
            :disabled="changing"
            @install="install"
          />
        </TabsContent>
        <TabsContent value="rules">
          <SpamEngineRules
            :engine="engine"
            :disabled="changing || busy"
            @default-rules="setDefaultRules"
            @refresh="load"
          />
        </TabsContent>
      </Tabs>
    </template>

    <BusyDialog
      v-model:open="removing"
      size="sm"
      :title="t('spam.removeTitle', { name: engine?.name ?? '' })"
      :description="t('spam.removeDescription')"
      :busy="changing"
    >
      <DialogFooter>
        <Button
          variant="outline"
          :disabled="changing"
          @click="removing = false"
        >
          {{ t('spam.cancel') }}
        </Button>
        <Button
          variant="destructive"
          :disabled="changing"
          @click="remove"
        >
          <Spinner
            v-if="changing"
            aria-hidden="true"
          />{{ t('spam.remove') }}
        </Button>
      </DialogFooter>
    </BusyDialog>
  </div>
</template>
