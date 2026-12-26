<script setup lang="ts">
import { computed, nextTick, ref, shallowRef, useTemplateRef, watch, type ComponentPublicInstance } from 'vue'
import { useI18n } from 'vue-i18n'
import { CheckIcon, CopyIcon, ExternalLinkIcon, LinkIcon, TriangleAlertIcon } from '@lucide/vue'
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
import { Spinner } from '@north-foundry/web-ui/spinner'
import BusyDialog from '@/components/BusyDialog.vue'
import RevokeShareDialog from './RevokeShareDialog.vue'
import { isLocalLink, shareLink, type RevocableShare } from './shareLink'

/**
 * Share a message. Opening the dialog shares nothing: it shows the link the user already has, or
 * offers to create it.
 */
const props = defineProps<{
  sharing: MessageSharing,

  /**
   * The signed-in user, because Owners also see the links of others.
   */
  userId: string | undefined,
  message: { id: string, subject: string } | null
}>()
const open = defineModel<boolean>('open', { required: true })

const client = useSandpostClient()
const { t } = useI18n()
const share = shallowRef<MessageShare | null>(null)
const checking = ref(false)
const creating = ref(false)
const error = ref('')
const linkField = useTemplateRef<ComponentPublicInstance>('linkField')
const revokeTarget = ref<RevocableShare | null>(null)
const { copied, error: copyError, copy, reset: resetCopy } = useCopy<'link'>()

const link = computed(() => share.value ? shareLink(props.sharing, share.value.token) : '')
const local = computed(() => Boolean(link.value) && isLocalLink(link.value))

/**
 * Look for the user's link to this message, ignoring an answer for one the dialog no longer shows.
 */
async function load(): Promise<void> {
  const identifier = props.message?.id
  if (!identifier || !client.shares) return
  share.value = null
  error.value = ''
  checking.value = true
  resetCopy()
  try {
    const existing = (await client.shares.list()).find((candidate) => candidate.messageId === identifier && candidate.ownerId === props.userId)
    if (props.message?.id === identifier) share.value = existing ?? null
  }
  catch (failure) {
    if (props.message?.id === identifier) error.value = describeError(failure, t('shares.loadError'))
  }
  finally {
    if (props.message?.id === identifier) checking.value = false
  }
}

/**
 * Share the message, then move the focus to its link: the button that had it is gone.
 */
async function create(): Promise<void> {
  const identifier = props.message?.id
  if (!identifier || !client.shares || creating.value) return
  creating.value = true
  error.value = ''
  try {
    const created = await client.shares.create(identifier)
    if (props.message?.id !== identifier) return
    share.value = created
    await nextTick()
    const field = linkField.value?.$el as Partial<HTMLElement> | undefined
    field?.focus?.()
  }
  catch (failure) {
    if (props.message?.id === identifier) error.value = describeError(failure, t('shares.createError'))
  }
  finally {
    creating.value = false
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
    :busy="creating"
  >
    <DialogBody class="flex flex-col gap-4">
      <Alert
        v-if="error"
        variant="destructive"
        role="alert"
      >
        <AlertDescription>{{ error }}</AlertDescription>
        <AlertAction v-if="!share">
          <Button
            variant="outline"
            size="sm"
            :disabled="checking || creating"
            @click="load"
          >
            {{ t('shares.retry') }}
          </Button>
        </AlertAction>
      </Alert>
      <Skeleton
        v-if="checking"
        class="h-9 w-full"
      />
      <Field v-else-if="share">
        <FieldLabel for="share-link">{{ t('shares.linkLabel') }}</FieldLabel>
        <div class="flex gap-2">
          <InputGroup class="flex-1">
            <InputGroupInput
              id="share-link"
              ref="linkField"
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
      <p v-else-if="!error">{{ t('shares.description') }}</p>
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
    <DialogFooter
      v-if="share"
      class="sm:justify-between"
    >
      <Button
        variant="outline"
        @click="confirmRevoke"
      >
        {{ t('shares.revokeMenu') }}
      </Button>
      <Button
        variant="outline"
        as="a"
        :href="link"
        target="_blank"
        rel="noopener noreferrer"
      >
        <ExternalLinkIcon />{{ t('shares.openPage') }}
      </Button>
    </DialogFooter>
    <DialogFooter v-else>
      <Button
        variant="outline"
        :disabled="creating"
        @click="open = false"
      >
        {{ t('shares.cancel') }}
      </Button>
      <Button
        :disabled="checking || creating"
        @click="create"
      >
        <Spinner
          v-if="creating"
          aria-hidden="true"
        />
        <LinkIcon v-else />{{ t('shares.create') }}
      </Button>
    </DialogFooter>
  </BusyDialog>
  <RevokeShareDialog v-model:share="revokeTarget" />
</template>
