<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { RouterLink, useRoute, useRouter } from 'vue-router'
import { ArrowLeftIcon, EllipsisIcon, ListChecksIcon, PackageIcon, ShieldIcon, Trash2Icon } from '@lucide/vue'
import type { SpamEngineDetails } from '@/api/contracts'
import { engineLabel, isInstalling } from '@/api/spamEngines'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Alert, AlertAction, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuTrigger
} from '@north-foundry/web-ui/dropdown-menu'
import { Empty, EmptyHeader, EmptyMedia, EmptyTitle } from '@north-foundry/web-ui/empty'
import { RadioGroup } from '@north-foundry/web-ui/radio-group'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import { Switch } from '@north-foundry/web-ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@north-foundry/web-ui/tabs'
import SpamEngineRules from './SpamEngineRules.vue'
import SpamEngineVersion from './SpamEngineVersion.vue'
import SpamRemoveDialog from './SpamRemoveDialog.vue'
import { useSpamEngines } from './useSpamEngines'

const { t } = useI18n()
const client = useSandpostClient()
const route = useRoute()
const router = useRouter()
const { engines, loading, failure, load, replace } = useSpamEngines(client.admin.spam)

const engine = computed(() => engines.value.find((candidate) => candidate.id === route.params.engine) ?? null)

/**
 * Page tab: the versions, or the rules once one is in use.
 */
const activeTab = computed<'versions' | 'rules'>({
  /**
   * Read the tab from the URL, where rules exist only for a version in use.
   */
  get: () => route.query.tab === 'rules' && engine.value?.version ? 'rules' : 'versions',

  /**
   * Reflect the tab in the URL so reloads and links reopen it.
   */
  set: (tab) => { void router.replace({ query: { ...route.query, tab: tab === 'rules' ? 'rules' : undefined } }) }
})

const changing = ref(false)
const changeError = ref('')

/**
 * The version whose removal waits for a confirmation, or null for the whole engine.
 */
const removedVersion = ref<string | null>(null)
const removing = ref(false)

/**
 * The version just chosen, marked at once while the server checks the user's rules with it.
 */
const choosing = ref<string | null>(null)

/**
 * How long a choice may take before the page says what it is waiting for, and how long it then says it,
 * in milliseconds. The check usually takes half a second: a text for that long would only flash.
 */
const CHOICE_DELAY = 1000
const CHOICE_TIME = 800
const choiceIsSlow = ref(false)

/**
 * Whether the controls look unavailable; during a quick choice they would only flicker.
 */
const locked = computed(() => changing.value && (choosing.value === null || choiceIsSlow.value))

/**
 * Why the version just chosen does not accept the user's rules, so the one in use stays.
 */
const refused = ref<{ version: string, problems: string[] } | null>(null)

const removalDescription = computed(() => {
  const version = removedVersion.value
  if (!engine.value || version === null) return t('spam.removeDescription')
  if (version !== engine.value.version) return t('spam.removeVersion.unused')
  const next = engine.value.versions.find((candidate) => candidate.installed && candidate.version !== version)
  return next ? t('spam.removeVersion.used', { next: next.version }) : t('spam.removeVersion.last')
})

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
 * Download a version, or its newer package.
 */
const install = (version: string): Promise<void> => change(({ id }) => client.admin.spam.install(id, version), t('spam.installError'))

/**
 * Use another downloaded version. When it refuses the user's rules, show what it says about them.
 */
async function use(version: string): Promise<void> {
  if (changing.value || version === engine.value?.version) return
  refused.value = null
  choosing.value = version
  let shown = Promise.resolve()
  const timer = setTimeout(() => {
    choiceIsSlow.value = true
    shown = new Promise((resolve) => { setTimeout(resolve, CHOICE_TIME) })
  }, CHOICE_DELAY)
  await change(async ({ id, enabled, defaultRules }) => {
    try {
      return await client.admin.spam.update(id, { enabled, defaultRules, version })
    }
    catch (error) {
      const { valid, problems } = await client.admin.spam.validateRules(id, version)
      if (valid) throw error
      refused.value = { version, problems }
      return (await client.admin.spam.list()).find((candidate) => candidate.id === id)!
    }
    finally {
      clearTimeout(timer)
      await shown
    }
  }, t('spam.updateError'))
  choosing.value = null
  choiceIsSlow.value = false
}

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
 * Ask before deleting a version, or the whole engine.
 */
function confirmRemoval(version: string | null): void {
  removedVersion.value = version
  removing.value = true
}

/**
 * Delete what was asked after the confirmation.
 */
async function remove(): Promise<void> {
  const version = removedVersion.value
  await change(({ id }) => (
    version === null ? client.admin.spam.remove(id) : client.admin.spam.removeVersion(id, version)
  ), t('spam.removeError'))
  removing.value = false
  refused.value = null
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
          <h1 class="font-redaction text-heading font-semibold tracking-tight">{{ engine.name }}</h1>
          <p class="text-control text-muted-foreground">{{ t('spam.engineDescription', { name: engine.name }) }}</p>
        </div>
        <div class="flex items-center gap-3">
          <label
            for="spam-engine-enabled"
            class="text-control"
          >{{ t('spam.active') }}</label>
          <Switch
            id="spam-engine-enabled"
            :model-value="engine.enabled"
            :disabled="!engine.version || locked"
            :class="{ 'loading-disabled': engine.version }"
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
                  :disabled="!engine.version || isInstalling(engine) || locked"
                  @select="confirmRemoval(null)"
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
          <TabsTrigger value="versions"><PackageIcon aria-hidden="true" />{{ t('spam.tab.versions') }}</TabsTrigger>
          <TabsTrigger
            value="rules"
            :disabled="!engine.version"
            :title="engine.version ? undefined : t('spam.rules.installFirst')"
          >
            <ListChecksIcon aria-hidden="true" />{{ t('spam.tab.rules') }}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="versions">
          <div class="flex flex-col gap-4">
            <p class="text-control text-muted-foreground">{{ t('spam.versions.description') }}</p>
            <RadioGroup
              class="gap-0 divide-y rounded border"
              :model-value="choosing ?? engine.version"
              :aria-label="t('spam.versions.label')"
              @update:model-value="use(String($event))"
            >
              <SpamEngineVersion
                v-for="version in engine.versions"
                :key="version.version"
                :name="engine.name"
                :version="version"
                :used="version.version === engine.version"
                :enabled="engine.enabled"
                :checking="choiceIsSlow && version.version === choosing"
                :first="!engine.version"
                :problems="refused?.version === version.version ? refused.problems : null"
                :disabled="locked"
                @install="install(version.version)"
                @remove="confirmRemoval(version.version)"
              />
            </RadioGroup>
            <dl class="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 px-4 text-control">
              <template v-if="engine.license">
                <dt class="text-muted-foreground">{{ t('spam.license') }}</dt>
                <dd>{{ engine.license }}</dd>
              </template>
              <template v-if="engine.homepage">
                <dt class="text-muted-foreground">{{ t('spam.website') }}</dt>
                <dd class="min-w-0 wrap-anywhere">
                  <a
                    :href="engine.homepage"
                    target="_blank"
                    rel="noreferrer"
                    class="underline underline-offset-4"
                  >{{ engine.homepage }}</a>
                </dd>
              </template>
            </dl>
          </div>
        </TabsContent>
        <TabsContent value="rules">
          <SpamEngineRules
            :engine="engine"
            :disabled="locked"
            @default-rules="setDefaultRules"
            @refresh="load"
          />
        </TabsContent>
      </Tabs>
    </template>

    <SpamRemoveDialog
      v-model:open="removing"
      :name="engine ? engineLabel({ name: engine.name, version: removedVersion }) : ''"
      :description="removalDescription"
      :busy="changing"
      @remove="remove"
    />
  </div>
</template>
