<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CircleCheckIcon, FileTextIcon, FolderOpenIcon, TriangleAlertIcon } from '@lucide/vue'
import type { SpamEngineDetails } from '@/api/contracts'
import FadeSwap from '@/components/FadeSwap.vue'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Button } from '@north-foundry/web-ui/button'
import { Collapsible, CollapsibleContent } from '@north-foundry/web-ui/collapsible'
import { Item, ItemActions, ItemContent, ItemDescription, ItemTitle } from '@north-foundry/web-ui/item'
import { Spinner } from '@north-foundry/web-ui/spinner'
import { Switch } from '@north-foundry/web-ui/switch'

const props = defineProps<{
  engine: SpamEngineDetails,

  /**
   * Whether a change is being saved.
   */
  disabled: boolean
}>()
const emit = defineEmits<{

  /**
   * Use the rules that come with the engine, or leave them out.
   */
  defaultRules: [enabled: boolean],

  /**
   * Read the engine again, because the files in the folder may have changed.
   */
  refresh: []
}>()
const { t } = useI18n()
const client = useSandpostClient()

/**
 * Shortest time the check is shown, in milliseconds, so that pressing the button has a visible effect.
 */
const CHECK_TIME = 500

const state = ref<'checking' | 'valid' | 'invalid' | 'failed'>('checking')
const problems = ref<string[]>([])

/**
 * Whether the problems are on screen; they stay there while the rules are checked again.
 */
const problemsOpen = ref(false)
const openError = ref('')
let request = 0

const statusText = computed(() => t(`spam.rules.${state.value}`))

/**
 * Let the engine check the rules it would use now. Only the answer to the latest request counts.
 */
async function check(): Promise<void> {
  const current = ++request
  state.value = 'checking'
  emit('refresh')
  const pause = new Promise((resolve) => { setTimeout(resolve, CHECK_TIME) })
  try {
    const result = await client.admin.spam.validateRules(props.engine.id)
    await pause
    if (current !== request) return
    if (!result.valid) problems.value = result.problems
    state.value = result.valid ? 'valid' : 'invalid'
    problemsOpen.value = !result.valid
  }
  catch (error) {
    await pause
    if (current !== request) return
    problems.value = [describeError(error, t('spam.rules.validateError'))]
    state.value = 'failed'
    problemsOpen.value = true
  }
}

/**
 * Show the folder with the user's rules in the system's file manager.
 */
async function openFolder(): Promise<void> {
  openError.value = ''
  try {
    await client.admin.spam.openRules?.(props.engine.id)
  }
  catch (error) {
    openError.value = describeError(error, t('spam.rules.openError'))
  }
}

watch(() => props.engine.defaultRules, () => void check())
onMounted(check)
onUnmounted(() => { request += 1 })
</script>

<template>
  <div class="flex flex-col gap-4">
    <Item variant="outline">
      <ItemContent>
        <ItemTitle as-child><label for="spam-default-rules">{{ t('spam.rules.default', { name: engine.name }) }}</label></ItemTitle>
        <FadeSwap>
          <ItemDescription :key="String(engine.defaultRules)">
            {{ t(!engine.defaultRulesOptional ? 'spam.rules.defaultRequired' : engine.defaultRules ? 'spam.rules.defaultDescription' : 'spam.rules.onlyYours') }}
          </ItemDescription>
        </FadeSwap>
      </ItemContent>
      <ItemActions>
        <Switch
          id="spam-default-rules"
          :model-value="engine.defaultRules"
          :disabled="!engine.defaultRulesOptional || disabled"
          :class="{ 'loading-disabled': engine.defaultRulesOptional }"
          @update:model-value="emit('defaultRules', $event)"
        />
      </ItemActions>
    </Item>

    <section
      v-if="engine.rules"
      class="rounded border"
      aria-labelledby="spam-own-rules"
    >
      <div class="flex flex-col gap-3 px-4 py-3">
        <div class="flex items-start justify-between gap-3 max-sm:flex-col">
          <div class="flex min-w-0 flex-col gap-1">
            <h2
              id="spam-own-rules"
              class="text-sm font-medium"
            >
              {{ t('spam.rules.own') }}
            </h2>
            <p class="text-sm text-muted-foreground">{{ t('spam.rules.ownDescription') }}</p>
          </div>
          <Button
            v-if="client.admin.spam.openRules"
            variant="outline"
            size="sm"
            @click="openFolder"
          >
            <FolderOpenIcon />{{ t('spam.rules.open') }}
          </Button>
        </div>
        <code class="rounded bg-muted px-3 py-2 text-xs wrap-anywhere select-text">{{ engine.rules.directory }}</code>
        <p
          v-if="openError"
          role="alert"
          class="text-sm text-destructive"
        >
          {{ openError }}
        </p>
        <ul
          v-if="engine.rules.files.length"
          class="flex flex-col gap-2 text-sm"
          :aria-label="t('spam.rules.files')"
        >
          <li
            v-for="file in engine.rules.files"
            :key="file"
            class="flex items-center gap-2"
          >
            <FileTextIcon
              class="size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <span class="min-w-0 truncate">{{ file }}</span>
          </li>
        </ul>
        <p
          v-else
          class="text-sm text-muted-foreground"
        >
          {{ t('spam.rules.noFiles') }}
        </p>
      </div>

      <div class="flex items-center justify-between gap-3 border-t px-4 py-2">
        <div
          role="status"
          class="min-w-0 text-sm"
        >
          <FadeSwap>
            <span
              :key="state"
              class="flex items-center gap-2"
              :class="state === 'invalid' || state === 'failed' ? 'text-destructive' : 'text-muted-foreground'"
            >
              <Spinner
                v-if="state === 'checking'"
                aria-hidden="true"
              />
              <CircleCheckIcon
                v-else-if="state === 'valid'"
                class="size-4 shrink-0"
                aria-hidden="true"
              />
              <TriangleAlertIcon
                v-else
                class="size-4 shrink-0"
                aria-hidden="true"
              />
              {{ statusText }}
            </span>
          </FadeSwap>
        </div>
        <Button
          variant="ghost"
          size="sm"
          class="loading-disabled"
          :disabled="state === 'checking' || disabled"
          @click="check"
        >
          {{ t('spam.rules.validate') }}
        </Button>
      </div>
      <Collapsible :open="problemsOpen">
        <CollapsibleContent>
          <ul class="flex flex-col gap-1 px-4 pb-3 font-mono text-xs wrap-anywhere select-text">
            <li
              v-for="(problem, index) in problems"
              :key="index"
            >
              {{ problem }}
            </li>
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </section>
  </div>
</template>
