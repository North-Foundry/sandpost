<script setup lang="ts">
import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { ImapAccountMode, IssuedImapCredentials } from '@/api/contracts'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Button } from '@north-foundry/web-ui/button'
import { ChoiceCard } from '@north-foundry/web-ui/choice-card'
import { DialogBody, DialogFooter } from '@north-foundry/web-ui/dialog'
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldLegend, FieldSet } from '@north-foundry/web-ui/field'
import { Input } from '@north-foundry/web-ui/input'
import { Spinner } from '@north-foundry/web-ui/spinner'
import BusyDialog from '@/components/BusyDialog.vue'
import { RadioGroup } from '@north-foundry/web-ui/radio-group'

/**
 * Create a personal IMAP account; the parent shows the issued password once.
 */
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ (event: 'created', credentials: IssuedImapCredentials): void }>()
const client = useSandpostClient()
const { t } = useI18n()
const name = ref('')
const username = ref('')
const mode = ref<ImapAccountMode>('mirror')
const creating = ref(false)
const error = ref('')

/**
 * Create the account and hand its one-time credentials to the parent.
 */
async function create(): Promise<void> {
  if (creating.value || !name.value.trim()) return
  creating.value = true
  error.value = ''
  try {
    const credentials = await client.imap.create({
      name: name.value.trim(),
      username: username.value.trim() || null,
      mode: mode.value
    })
    open.value = false
    emit('created', credentials)
  }
  catch (failure) {
    const message = describeError(failure, t('imap.errors.createAccount'))
    error.value = message === 'Conflict' ? t('imap.errors.usernameTaken') : message
  }
  finally {
    creating.value = false
  }
}

watch(open, (isOpen) => {
  if (!isOpen) return
  name.value = ''
  username.value = ''
  mode.value = 'mirror'
  error.value = ''
})
</script>

<template>
  <BusyDialog
    v-model:open="open"
    :title="t('imap.create.title')"
    :description="t('imap.create.description')"
    :busy="creating"
  >
    <form
      class="contents"
      @submit.prevent="create"
    >
      <DialogBody class="flex flex-col gap-4">
        <FieldGroup>
          <Field :data-disabled="creating">
            <FieldLabel for="imap-account-name">{{ t('imap.common.name') }}</FieldLabel>
            <Input
              id="imap-account-name"
              v-model="name"
              :placeholder="t('imap.create.namePlaceholder')"
              required
              maxlength="100"
              autocomplete="off"
              :disabled="creating"
            />
            <FieldDescription>{{ t('imap.create.nameDescription') }}</FieldDescription>
          </Field>
          <Field :data-disabled="creating">
            <FieldLabel for="imap-account-username">{{ t('imap.connection.username') }} <span class="font-normal text-muted-foreground">({{ t('imap.common.optional') }})</span></FieldLabel>
            <Input
              id="imap-account-username"
              v-model="username"
              class="font-mono"
              maxlength="64"
              autocomplete="off"
              spellcheck="false"
              :disabled="creating"
            />
            <FieldDescription>{{ t('imap.create.usernameDescription') }}</FieldDescription>
          </Field>
          <FieldSet>
            <FieldLegend variant="label">{{ t('imap.account.mode') }}</FieldLegend>
            <RadioGroup
              v-model="mode"
              :disabled="creating"
              :aria-label="t('imap.account.mode')"
            >
              <ChoiceCard
                value="mirror"
                :title="t('imap.account.mirror')"
                :description="t('imap.account.mirrorDescription')"
              />
              <ChoiceCard
                value="independent"
                :title="t('imap.account.independent')"
                :description="t('imap.account.independentDescription')"
              />
            </RadioGroup>
          </FieldSet>
          <FieldError
            v-if="error"
            role="alert"
          >
            {{ error }}
          </FieldError>
        </FieldGroup>
      </DialogBody>
      <DialogFooter>
        <Button
          variant="outline"
          type="button"
          :disabled="creating"
          @click="open = false"
        >
          {{ t('imap.common.cancel') }}
        </Button>
        <Button
          type="submit"
          :disabled="creating || !name.trim()"
        >
          <Spinner
            v-if="creating"
            aria-hidden="true"
          />{{ creating ? t('imap.create.creating') : t('imap.create.submit') }}
        </Button>
      </DialogFooter>
    </form>
  </BusyDialog>
</template>
