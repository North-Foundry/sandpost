<script setup lang="ts">
import { computed, useId } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckIcon, CircleIcon, DownloadIcon, Trash2Icon, TriangleAlertIcon } from '@lucide/vue'
import type { SpamEngineVersion } from '@/api/contracts'
import { engineLabel } from '@/api/spamEngines'
import FadeSwap from '@/components/FadeSwap.vue'
import { formatBytes } from '@/utils/format'
import { Button } from '@north-foundry/web-ui/button'
import { Collapsible, CollapsibleContent } from '@north-foundry/web-ui/collapsible'
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@north-foundry/web-ui/item'
import { Progress } from '@north-foundry/web-ui/progress'
import { RadioGroupItem } from '@north-foundry/web-ui/radio-group'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { INSTALLATION_STEPS, useInstallationSteps } from './useInstallationSteps'

const props = defineProps<{
  /**
   * The engine this is a version of.
   */
  name: string,
  version: SpamEngineVersion,

  /**
   * Whether this is the chosen version, and whether its engine is on, so that it checks messages.
   */
  used: boolean,
  enabled: boolean,

  /**
   * Whether this version was just chosen and is still reading the user's rules.
   */
  checking: boolean,

  /**
   * Whether the engine has no version yet, so this one would be used at once.
   */
  first: boolean,

  /**
   * What this version found wrong in the user's rules when it was last chosen, if it refused them.
   */
  problems: string[] | null,

  /**
   * Whether a request is on its way, so nothing else can be asked.
   */
  disabled: boolean
}>()
const emit = defineEmits<{ install: [], remove: [] }>()
const { t } = useI18n()
const id = useId()
const { open, step, failure, percentage, busy, shown } = useInstallationSteps(computed(() => props.version))

/**
 * The version as the installation on screen has left it so far.
 */
const current = computed(() => shown.value ?? props.version)
const label = computed(() => engineLabel({ name: props.name, version: props.version.version }))

/**
 * What the row says under the version.
 */
const state = computed<'installing' | 'unavailable' | 'missing' | 'updatable' | 'checking' | 'used' | 'off' | 'installed'>(() => {
  if (busy.value) return 'installing'
  if (props.checking) return 'checking'
  if (!current.value.installed) return current.value.available ? 'missing' : 'unavailable'
  if (current.value.available) return 'updatable'
  if (!props.used) return 'installed'
  return props.enabled ? 'used' : 'off'
})
const description = computed(() => t(`spam.package.${state.value}`, { size: formatBytes(current.value.available?.size ?? 0) }))

/**
 * What the button that downloads says.
 */
const installText = computed(() => {
  if (busy.value) return t('spam.installing')
  if (failure.value) return t('spam.retry')
  if (current.value.installed) return t('spam.update')
  return t(props.first ? 'spam.install' : 'spam.download')
})

/**
 * Tell a finished step from the current one and those still to come.
 */
function progressOf(name: typeof INSTALLATION_STEPS[number]): 'done' | 'current' | 'waiting' {
  if (step.value === 'ready') return 'done'
  const distance = INSTALLATION_STEPS.indexOf(name) - INSTALLATION_STEPS.findIndex((candidate) => candidate === step.value)
  return distance < 0 ? 'done' : distance === 0 ? 'current' : 'waiting'
}
</script>

<template>
  <div
    class="transition-colors duration-200"
    :class="{ 'bg-muted/50': used }"
  >
    <Item class="max-sm:flex-wrap">
      <RadioGroupItem
        :id="id"
        :value="version.version"
        :disabled="!current.installed || busy"
        :aria-describedby="`${id}-state`"
      />
      <ItemContent>
        <label
          :for="id"
          class="flex flex-col gap-1"
          :class="{ 'cursor-pointer': current.installed && !used }"
        >
          <ItemTitle class="tabular-nums">{{ version.version }}</ItemTitle>
          <FadeSwap>
            <ItemDescription
              :id="`${id}-state`"
              :key="state"
            >{{ description }}</ItemDescription>
          </FadeSwap>
        </label>
      </ItemContent>
      <ItemActions>
        <Button
          v-if="current.available"
          :variant="first ? 'default' : 'outline'"
          size="sm"
          :disabled="busy || disabled"
          :aria-label="`${installText}: ${label}`"
          @click="emit('install')"
        >
          <Spinner
            v-if="busy"
            aria-hidden="true"
          /><DownloadIcon v-else />{{ installText }}
        </Button>
        <Button
          v-if="current.installed"
          variant="ghost"
          size="icon-sm"
          :disabled="busy || disabled"
          :aria-label="t('spam.removeEngine', { name: label })"
          :title="t('spam.removeEngine', { name: label })"
          @click="emit('remove')"
        >
          <Trash2Icon />
        </Button>
      </ItemActions>
    </Item>
    <Collapsible :open="open">
      <CollapsibleContent>
        <div class="flex flex-col gap-3 border-t px-4 py-3">
          <Progress
            :model-value="percentage"
            :status="failure ? 'error' : 'normal'"
            :aria-label="t('spam.progress', { name: label })"
          />
          <ol class="flex flex-wrap gap-x-6 gap-y-2 text-control">
            <li
              v-for="stepName in INSTALLATION_STEPS"
              :key="stepName"
              class="flex items-center gap-2 transition-colors duration-200"
              :class="progressOf(stepName) === 'current' ? 'text-foreground' : 'text-muted-foreground'"
              :aria-current="progressOf(stepName) === 'current' ? 'step' : undefined"
            >
              <CheckIcon
                v-if="progressOf(stepName) === 'done'"
                class="size-4"
                aria-hidden="true"
              />
              <CircleIcon
                v-else-if="progressOf(stepName) === 'waiting'"
                class="size-4 opacity-50"
                aria-hidden="true"
              />
              <TriangleAlertIcon
                v-else-if="failure"
                class="size-4 text-destructive"
                aria-hidden="true"
              />
              <Spinner
                v-else
                aria-hidden="true"
              />
              {{ t(`spam.step.${stepName}`) }}
            </li>
          </ol>
          <p
            v-if="failure"
            role="alert"
            class="text-control text-destructive"
          >
            {{ t(`spam.failed.${failure}`) }}
          </p>
        </div>
      </CollapsibleContent>
    </Collapsible>
    <Collapsible :open="problems !== null">
      <CollapsibleContent>
        <div
          role="alert"
          class="flex flex-col gap-2 border-t px-4 py-3 text-control"
        >
          <p class="text-destructive">{{ t('spam.refused', { version: version.version }) }}</p>
          <ul class="flex flex-col gap-1 font-mono text-micro wrap-anywhere select-text">
            <li
              v-for="(problem, index) in problems ?? []"
              :key="index"
            >
              {{ problem }}
            </li>
          </ul>
        </div>
      </CollapsibleContent>
    </Collapsible>
    <p
      role="status"
      class="sr-only"
    >
      {{ open && !failure ? t(`spam.step.${step}`) : '' }}
    </p>
  </div>
</template>
