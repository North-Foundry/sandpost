<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckIcon, CopyIcon, TriangleAlertIcon } from '@lucide/vue'
import type { IssuedAccessToken } from '@/api/contracts'
import { useCopy } from '@/composables/useCopy'
import { useMenuModal } from '@/runtime/menuCommands'
import { Alert, AlertDescription, AlertTitle } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { Checkbox } from '@north-foundry/web-ui/checkbox'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@north-foundry/web-ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from '@north-foundry/web-ui/field'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@north-foundry/web-ui/input-group'
import { claudeCodeCommand, jsonConfiguration } from './connection'

/**
 * Show a new token exactly once, with what clients need to connect.
 *
 * The parent owns the secret and must drop it on `closed`; this dialog can only be dismissed after
 * the user confirms that it was saved.
 */
const props = defineProps<{ issued: IssuedAccessToken | null, url: string | null }>()
const emit = defineEmits<{
  /**
   * Tell the parent to discard the one-time secret.
   */
  (event: 'closed'): void
}>()

type CopyTarget = 'secret' | 'command' | 'configuration'

useMenuModal(() => Boolean(props.issued))
const { t } = useI18n()
const acknowledged = ref(false)
const { copied, error: copyError, copy, reset: resetCopy } = useCopy<CopyTarget>()

const fields = computed(() => {
  const { issued, url } = props
  if (!issued) return []
  return [
    { target: 'secret' as const, label: t('accessTokens.secret'), value: issued.secret, description: undefined },
    ...(url ? [{
      target: 'command' as const,
      label: t('accessTokens.command'),
      value: claudeCodeCommand(url, issued.secret),
      description: t('accessTokens.commandDescription')
    }] : [])
  ]
})

/**
 * Copy the configuration other clients read from a file.
 */
async function copyConfiguration(): Promise<void> {
  if (props.issued && props.url) await copy(jsonConfiguration(props.url, props.issued.secret), 'configuration')
}

/**
 * Close only after the explicit confirmation; the parent then forgets the secret.
 */
function close(): void {
  if (acknowledged.value) emit('closed')
}

watch(() => props.issued, () => {
  acknowledged.value = false
  resetCopy()
})
</script>

<template>
  <Dialog
    :open="Boolean(issued)"
    @update:open="!$event && close()"
  >
    <DialogContent
      :close-label="t('common.close')"
      :show-close-button="acknowledged"
      @escape-key-down="!acknowledged && $event.preventDefault()"
      @pointer-down-outside="$event.preventDefault()"
      @interact-outside="$event.preventDefault()"
    >
      <DialogHeader>
        <DialogTitle>{{ t('accessTokens.created') }}</DialogTitle>
        <DialogDescription>{{ t('accessTokens.createdDescription', { name: issued?.accessToken.name ?? '' }) }}</DialogDescription>
      </DialogHeader>
      <DialogBody class="flex flex-col gap-4">
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertTitle>{{ t('accessTokens.saveNow') }}</AlertTitle>
          <AlertDescription>{{ t('accessTokens.shownOnce') }}</AlertDescription>
        </Alert>
        <FieldGroup>
          <Field
            v-for="field in fields"
            :key="field.target"
          >
            <FieldLabel :for="`access-token-${field.target}`">{{ field.label }}</FieldLabel>
            <InputGroup>
              <InputGroupInput
                :id="`access-token-${field.target}`"
                :model-value="field.value"
                readonly
                class="font-mono"
                autocomplete="off"
                spellcheck="false"
                @focus="($event.target as HTMLInputElement).select()"
              />
              <InputGroupAddon align="inline-end">
                <InputGroupButton
                  size="icon-xs"
                  :aria-label="t('accessTokens.copyField', { field: field.label })"
                  @click="copy(field.value, field.target)"
                >
                  <CheckIcon
                    v-if="copied === field.target"
                    class="text-success"
                  />
                  <CopyIcon v-else />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
            <FieldDescription v-if="field.description">{{ field.description }}</FieldDescription>
          </Field>
          <FieldError
            v-if="copyError"
            role="alert"
          >
            {{ copyError }}
          </FieldError>
          <span
            class="sr-only"
            role="status"
          >{{ copied ? t('accessTokens.copied') : '' }}</span>
        </FieldGroup>
      </DialogBody>
      <DialogFooter>
        <div class="flex w-full flex-col gap-4">
          <Field orientation="horizontal">
            <Checkbox
              id="access-token-saved"
              v-model="acknowledged"
            />
            <FieldLabel for="access-token-saved">{{ t('accessTokens.saved') }}</FieldLabel>
          </Field>
          <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button
              v-if="url"
              variant="outline"
              type="button"
              @click="copyConfiguration"
            >
              <CheckIcon
                v-if="copied === 'configuration'"
                class="text-success"
              />
              <CopyIcon v-else />
              {{ t('accessTokens.copyConfiguration') }}
            </Button>
            <Button
              type="button"
              class="sm:ml-auto"
              :disabled="!acknowledged"
              @click="close"
            >
              {{ t('accessTokens.done') }}
            </Button>
          </div>
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
