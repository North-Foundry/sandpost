<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSandpostClient } from '@/runtime/client'
import { describeError } from '@/utils/errors'
import { Button } from '@north-foundry/web-ui/button'
import { DialogFooter } from '@north-foundry/web-ui/dialog'
import { FieldError } from '@north-foundry/web-ui/field'
import { Spinner } from '@north-foundry/web-ui/spinner'
import BusyDialog from '@/components/BusyDialog.vue'
import type { RevocableShare } from './shareLink'

const share = defineModel<RevocableShare | null>('share', { required: true })
const emit = defineEmits<{
  /**
   * Tell the parent that this link no longer works.
   */
  (event: 'revoked', id: string): void
}>()

const client = useSandpostClient()
const { t } = useI18n()
const revoking = ref(false)
const error = ref('')

/**
 * The last share asked about, so the text stays while the dialog fades out.
 */
const shown = shallowRef(share.value)
watch(share, (next) => {
  if (!next) return
  shown.value = next
  error.value = ''
})

const description = computed(() => {
  if (!shown.value) return ''
  const effect = t('shares.revokeEffect', { subject: shown.value.subject || t('mail.detail.noSubject') })
  return `${effect}\n${shown.value.deletedFromMailbox ? t('shares.revokeDeletes') : t('shares.revokeKeeps')}`
})

/**
 * Revoke the confirmed link.
 */
async function revoke(): Promise<void> {
  const target = share.value
  if (!target || !client.shares || revoking.value) return
  revoking.value = true
  error.value = ''
  try {
    await client.shares.revoke(target.id)
    share.value = null
    emit('revoked', target.id)
  }
  catch (failure) {
    error.value = describeError(failure, t('shares.revokeError'))
  }
  finally {
    revoking.value = false
  }
}
</script>

<template>
  <BusyDialog
    :open="Boolean(share)"
    size="sm"
    :title="t('shares.revokeTitle')"
    :description="description"
    :busy="revoking"
    @update:open="!$event && (share = null)"
  >
    <FieldError
      v-if="error"
      role="alert"
    >
      {{ error }}
    </FieldError>
    <DialogFooter>
      <Button
        variant="outline"
        :disabled="revoking"
        @click="share = null"
      >
        {{ t('shares.cancel') }}
      </Button>
      <Button
        variant="destructive"
        :disabled="revoking"
        @click="revoke"
      >
        <Spinner
          v-if="revoking"
          aria-hidden="true"
        />{{ revoking ? t('shares.revoking') : t('shares.revoke') }}
      </Button>
    </DialogFooter>
  </BusyDialog>
</template>
