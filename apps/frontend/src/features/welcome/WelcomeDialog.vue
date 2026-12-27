<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { DialogTitle } from 'reka-ui'
import { Alert, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { ChoiceCard } from '@north-foundry/web-ui/choice-card'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter } from '@north-foundry/web-ui/dialog'
import { RadioGroup } from '@north-foundry/web-ui/radio-group'
import { ViewStack, ViewStackItem } from '@north-foundry/web-ui/view-stack'
import { LOGIN_STARTS, type BackgroundChoices, type BackgroundState } from '@/api/desktop'
import mark from '@/assets/sandpost-mark.svg'
import { useMenuModal } from '@/runtime/menuCommands'
import { loginStartsFor, WELCOME_STEPS, type WelcomeStep } from './steps'

/**
 * Greets who opens the desktop app for the first time and asks how it should run. Closing it early
 * changes nothing, and it comes back the next time.
 */
const props = defineProps<{
  background: BackgroundState,

  /**
   * Save the answers, reporting whether that worked.
   */
  save: (choices: BackgroundChoices) => Promise<boolean>
}>()
const open = defineModel<boolean>('open', { required: true })
const { t } = useI18n()
useMenuModal(() => open.value)

const step = ref<WelcomeStep>('welcome')
const position = computed(() => WELCOME_STEPS.indexOf(step.value))
const isLast = computed(() => position.value === WELCOME_STEPS.length - 1)

const quitChoice = ref<'background' | 'stop'>(props.background.keepRunning ? 'background' : 'stop')
const loginStart = ref(props.background.loginStart)
const keepRunning = computed(() => quitChoice.value === 'background')
const loginStarts = computed(() => loginStartsFor(LOGIN_STARTS, keepRunning.value))
watch(loginStarts, (available) => { if (!available.includes(loginStart.value)) loginStart.value = 'off' })

/*
 * Each question starts from its current answer, so that a screen reader reads the question too.
 */
const form = useTemplateRef<HTMLFormElement>('form')
watch(step, async (current) => {
  await nextTick()
  form.value?.querySelector<HTMLElement>(`[data-question="${current}"] [aria-checked="true"]`)?.focus()
})

/**
 * Open on the button that goes on, rather than on the first one, which would close the dialog.
 */
function focusStart(): void {
  form.value?.querySelector<HTMLElement>('button[type="submit"]')?.focus()
}

const saving = ref(false)
const failed = ref(false)

/**
 * Go to the step before or after this one.
 */
function move(offset: -1 | 1): void {
  step.value = WELCOME_STEPS[position.value + offset] ?? step.value
}

/**
 * Go on, or save after the last question.
 */
async function next(): Promise<void> {
  if (!isLast.value) return move(1)
  saving.value = true
  failed.value = !await props.save({ keepRunning: keepRunning.value, loginStart: loginStart.value })
  saving.value = false
  if (!failed.value) open.value = false
}
</script>

<template>
  <Dialog v-model:open="open">
    <DialogContent
      :show-close-button="false"
      @pointer-down-outside.prevent
      @open-auto-focus.prevent="focusStart"
    >
      <form
        ref="form"
        class="contents"
        @submit.prevent="next"
      >
        <!--
          The body is what animates the height. The titles come from Reka UI because many themes draw the
          library's as the title bar of the window, while these stand inside the views.
        -->
        <DialogBody class="flex flex-col gap-4">
          <!-- The mark on its grid of 26 × 22 pixels, six to one. It stands still when the system reduces motion. -->
          <img
            :src="mark"
            class="mx-auto h-[132px] w-[156px]"
            alt=""
            draggable="false"
          >
          <ViewStack
            :view="step"
            animation="dither"
          >
            <ViewStackItem
              value="welcome"
              class="flex flex-col gap-2 text-center"
            >
              <DialogTitle class="font-redaction font-semibold text-title">{{ t('welcome.title') }}</DialogTitle>
              <DialogDescription class="text-balance">{{ t('welcome.description') }}</DialogDescription>
            </ViewStackItem>
            <ViewStackItem
              value="quit"
              class="flex flex-col gap-4"
            >
              <div class="flex flex-col gap-2 text-center">
                <DialogTitle class="font-redaction font-semibold text-heading">{{ t('welcome.quit.title') }}</DialogTitle>
                <DialogDescription class="text-balance">{{ t('welcome.quit.description') }}</DialogDescription>
              </div>
              <RadioGroup
                v-model="quitChoice"
                data-question="quit"
                :aria-label="t('welcome.quit.title')"
              >
                <ChoiceCard
                  value="background"
                  :title="t('welcome.quit.background')"
                  :description="t('welcome.quit.backgroundHint')"
                />
                <ChoiceCard
                  value="stop"
                  :title="t('welcome.quit.stop')"
                  :description="t('welcome.quit.stopHint')"
                />
              </RadioGroup>
            </ViewStackItem>
            <ViewStackItem
              value="login"
              class="flex flex-col gap-4"
            >
              <div class="flex flex-col gap-2 text-center">
                <DialogTitle class="font-redaction font-semibold text-heading">{{ t('welcome.login.title') }}</DialogTitle>
                <DialogDescription class="text-balance">{{ t('welcome.login.description') }}</DialogDescription>
              </div>
              <RadioGroup
                v-model="loginStart"
                data-question="login"
                :aria-label="t('welcome.login.title')"
              >
                <ChoiceCard
                  v-for="choice in loginStarts"
                  :key="choice"
                  :value="choice"
                  :title="t(`settings.loginStarts.${choice}`)"
                  :description="t(`settings.loginStartHints.${choice}`)"
                />
              </RadioGroup>
            </ViewStackItem>
          </ViewStack>
          <Alert
            v-if="failed"
            variant="destructive"
          >
            <AlertDescription>{{ t('welcome.failed') }}</AlertDescription>
          </Alert>
        </DialogBody>
        <DialogFooter>
          <Button
            v-if="position === 0"
            type="button"
            variant="outline"
            @click="open = false"
          >
            {{ t('welcome.later') }}
          </Button>
          <Button
            v-else
            type="button"
            variant="outline"
            :disabled="saving"
            @click="move(-1)"
          >
            {{ t('welcome.back') }}
          </Button>
          <Button
            type="submit"
            :disabled="saving"
          >
            {{ t(isLast ? 'welcome.finish' : position === 0 ? 'welcome.start' : 'welcome.next') }}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  </Dialog>
</template>
