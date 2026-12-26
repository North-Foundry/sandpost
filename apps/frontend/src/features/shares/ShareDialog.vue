<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckIcon, CopyIcon, ExternalLinkIcon, TriangleAlertIcon } from '@lucide/vue'
import type { MessageShare, MessageSharing } from '@/api/contracts'
import { useCopy } from '@/composables/useCopy'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Alert, AlertAction, AlertDescription, AlertTitle } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { DialogBody, DialogFooter } from '@north-foundry/web-ui/dialog'
import { Field, FieldDescription, FieldError, FieldLabel } from '@north-foundry/web-ui/field'
import { InputGroup, InputGroupInput } from '@north-foundry/web-ui/input-group'
import { Skeleton } from '@north-foundry/web-ui/skeleton'
import BusyDialog from '@/components/BusyDialog.vue'
import RevokeShareDialog from './RevokeShareDialog.vue'
import { isLocalLink, shareLink, type RevocableShare } from './shareLink'

/**
 * Share a message: opening the dialog creates its link, or finds the one the user already has.
 */
const props = defineProps<{ sharing: MessageSharing, message: { id: string, subject: string } | null }>()
const open = defineModel<boolean>('open', { required: true })

const client = useSandpostClient()
const { t } = useI18n()
const share = shallowRef<MessageShare | null>(null)
const error = ref('')
const revokeTarget = ref<RevocableShare | null>(null)
const { copied, error: copyError, copy, reset: resetCopy } = useCopy<'link'>()

const link = computed(() => share.value ? shareLink(props.sharing, share.value.token) : '')
const local = computed(() => Boolean(link.value) && isLocalLink(link.value))

/**
 * Create or find the link, ignoring an answer for a message the dialog no longer shows.
 */
async function load(): Promise<void> {
  const identifier = props.message?.id
  if (!identifier || !client.shares) return
  share.value = null
  error.value = ''
  resetCopy()
  try {
    const created = await client.shares.create(identifier)
    if (props.message?.id === identifier) share.value = created
  }
  catch (failure) {
    if (props.message?.id === identifier) error.value = describeError(failure, t('shares.createError'))
  }
}

/**
 * Leave this dialog for the confirmation.
 */
function confirmRevoke(): void {
  if (!share.value) return
  revokeTarget.value = { id: share.value.id, subject: props.message?.subject ?? '', deletedFromMailbox: false }
  open.value = false
}

watch(open, (shown) => { if (shown) void load() }, { immediate: true })
</script>

<template>
  <BusyDialog
    v-model:open="open"
    :title="t('shares.dialogTitle')"
    :description="message?.subject || t('mail.detail.noSubject')"
  >
    <DialogBody class="flex flex-col gap-4">
      <Alert
        v-if="error"
        variant="destructive"
        role="alert"
      >
        <AlertDescription>{{ error }}</AlertDescription>
        <AlertAction>
          <Button
            variant="outline"
            size="sm"
            @click="load"
          >
            {{ t('shares.retry') }}
          </Button>
        </AlertAction>
      </Alert>
      <Field v-else>
        <FieldLabel for="share-link">{{ t('shares.linkLabel') }}</FieldLabel>
        <div class="flex gap-2">
          <Skeleton
            v-if="!share"
            class="h-9 flex-1"
          />
          <InputGroup
            v-else
            class="flex-1"
          >
            <InputGroupInput
              id="share-link"
              :model-value="link"
              readonly
              class="font-mono"
              autocomplete="off"
              spellcheck="false"
              @focus="($event.target as HTMLInputElement).select()"
            />
          </InputGroup>
          <Button
            type="button"
            :disabled="!share"
            @click="copy(link, 'link')"
          >
            <CheckIcon v-if="copied" />
            <CopyIcon v-else />{{ copied ? t('shares.copied') : t('shares.copy') }}
          </Button>
        </div>
        <FieldError
          v-if="copyError"
          role="alert"
        >
          {{ copyError }}
        </FieldError>
        <span
          class="sr-only"
          role="status"
        >{{ copied ? t('shares.copied') : '' }}</span>
      </Field>
      <Alert
        v-if="local"
        variant="warning"
      >
        <TriangleAlertIcon />
        <AlertTitle>{{ t('shares.localTitle') }}</AlertTitle>
        <AlertDescription>{{ t('shares.localDescription', { setting: 'http.public_url' }) }}</AlertDescription>
      </Alert>
      <FieldDescription>{{ t('shares.contentWarning') }}</FieldDescription>
      <FieldDescription>{{ t('shares.lifetime') }}</FieldDescription>
    </DialogBody>
    <DialogFooter class="sm:justify-between">
      <Button
        variant="outline"
        :disabled="!share"
        @click="confirmRevoke"
      >
        {{ t('shares.revokeMenu') }}
      </Button>
      <Button
        v-if="share"
        variant="outline"
        as="a"
        :href="link"
        target="_blank"
        rel="noopener noreferrer"
      >
        <ExternalLinkIcon />{{ t('shares.openPage') }}
      </Button>
    </DialogFooter>
  </BusyDialog>
  <RevokeShareDialog v-model:share="revokeTarget" />
</template>
