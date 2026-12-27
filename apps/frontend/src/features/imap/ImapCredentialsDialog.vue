<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckIcon, CopyIcon, TriangleAlertIcon } from '@lucide/vue'
import type { IssuedImapCredentials } from '@/api/contracts'
import { Alert, AlertDescription, AlertTitle } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { Checkbox } from '@north-foundry/web-ui/checkbox'
import { useMenuModal } from '@/runtime/menuCommands'
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@north-foundry/web-ui/dialog'
import { Field, FieldError, FieldGroup, FieldLabel } from '@north-foundry/web-ui/field'
import { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput } from '@north-foundry/web-ui/input-group'
import { Separator } from '@north-foundry/web-ui/separator'
import ImapServerNotice from './ImapServerNotice.vue'
import ImapSetupInstructions from './ImapSetupInstructions.vue'
import { imapConnectionFields, type ImapConnectionField } from './security'
import { useCopy } from '@/composables/useCopy'

/**
 * Show freshly issued IMAP credentials exactly once.
 *
 * The parent owns the credentials and must drop them on `closed`; this dialog keeps no copy of the
 * password and can only be dismissed after the user confirms the credentials were saved.
 */
const props = defineProps<{ credentials: IssuedImapCredentials | null, regenerated: boolean }>()
useMenuModal(() => Boolean(props.credentials))
const emit = defineEmits<{
  /**
   * Tell the parent to discard the one-time credentials.
   */
  (event: 'closed'): void
}>()

type CopyTarget = ImapConnectionField['key'] | 'all'

const acknowledged = ref(false)
const { t, locale } = useI18n()
const { copied, error: copyError, copy: copyValue, reset: resetCopy } = useCopy<CopyTarget>()

const fields = computed(() => {
  void locale.value
  return props.credentials
    ? imapConnectionFields(props.credentials.server, props.credentials.account, props.credentials.password)
    : []
})

/**
 * Copy one value, or every connection detail, and briefly confirm it inline.
 */
async function copy(target: CopyTarget): Promise<void> {
  const text = target === 'all'
    ? fields.value.map((field) => `${field.label}: ${field.value}`).join('\n')
    : fields.value.find((field) => field.key === target)?.value ?? ''
  await copyValue(text, target)
}

/**
 * Close only after the explicit confirmation; the parent then forgets the password.
 */
function close(): void {
  if (!acknowledged.value) return
  emit('closed')
}

watch(() => props.credentials, () => {
  acknowledged.value = false
  resetCopy()
})
</script>

<template>
  <Dialog
    :open="Boolean(credentials)"
    @update:open="!$event && close()"
  >
    <DialogContent
      full-height
      :close-label="t('common.close')"
      :show-close-button="acknowledged"
      @escape-key-down="!acknowledged && $event.preventDefault()"
      @pointer-down-outside="$event.preventDefault()"
      @interact-outside="$event.preventDefault()"
    >
      <DialogHeader>
        <DialogTitle>{{ regenerated ? t('imap.credentials.newPassword') : t('imap.credentials.created') }}</DialogTitle>
        <DialogDescription>{{ t('imap.credentials.detailsFor') }} <span class="font-medium text-foreground">{{ credentials?.account.name }}</span>.</DialogDescription>
      </DialogHeader>

      <DialogBody class="flex flex-col gap-4">
        <Alert variant="warning">
          <TriangleAlertIcon />
          <AlertTitle>{{ t('imap.credentials.savePassword') }}</AlertTitle>
          <AlertDescription>{{ t('imap.credentials.passwordShownOnce') }}</AlertDescription>
        </Alert>
        <Alert
          v-if="regenerated"
          variant="destructive"
        >
          <AlertTitle>{{ t('imap.credentials.previousPasswordInvalid') }}</AlertTitle>
          <AlertDescription>{{ t('imap.credentials.previousPasswordDescription') }}</AlertDescription>
        </Alert>
        <ImapServerNotice
          v-if="credentials"
          :server="credentials.server"
        />

        <FieldGroup class="grid sm:grid-cols-2">
          <Field
            v-for="field in fields"
            :key="field.key"
            :class="field.key === 'password' && 'sm:col-span-2'"
          >
            <FieldLabel :for="`imap-credential-${field.key}`">{{ field.label }}</FieldLabel>
            <InputGroup>
              <InputGroupInput
                :id="`imap-credential-${field.key}`"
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
                  :aria-label="t('imap.credentials.copyField', { field: field.label.toLowerCase() })"
                  @click="copy(field.key)"
                >
                  <CheckIcon
                    v-if="copied === field.key"
                    class="text-success"
                  />
                  <CopyIcon v-else />
                </InputGroupButton>
              </InputGroupAddon>
            </InputGroup>
          </Field>
          <FieldError
            v-if="copyError"
            class="sm:col-span-2"
            role="alert"
          >
            {{ copyError }}
          </FieldError>
        </FieldGroup>

        <Separator />
        <div class="flex flex-col gap-3">
          <h3 class="text-control font-medium">{{ t('imap.credentials.setupClient') }}</h3>
          <ImapSetupInstructions
            v-if="credentials"
            :server="credentials.server"
            :username="credentials.account.username"
          />
        </div>
      </DialogBody>

      <DialogFooter>
        <div class="flex w-full flex-col gap-4">
          <Field orientation="horizontal">
            <Checkbox
              id="imap-credentials-saved"
              v-model="acknowledged"
            />
            <FieldLabel for="imap-credentials-saved">{{ t('imap.credentials.savedConfirmation') }}</FieldLabel>
          </Field>
          <div class="flex flex-col-reverse gap-2 sm:flex-row sm:justify-between">
            <Button
              variant="outline"
              type="button"
              @click="copy('all')"
            >
              <CheckIcon
                v-if="copied === 'all'"
                class="text-success"
              />
              <CopyIcon v-else />
              {{ t('imap.credentials.copyDetails') }}
            </Button>
            <Button
              type="button"
              :disabled="!acknowledged"
              @click="close"
            >
              {{ t('imap.common.done') }}
            </Button>
          </div>
        </div>
      </DialogFooter>
    </DialogContent>
  </Dialog>
</template>
