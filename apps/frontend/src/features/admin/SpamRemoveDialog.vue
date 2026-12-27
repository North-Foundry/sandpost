<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import BusyDialog from '@/components/BusyDialog.vue'
import { Button } from '@north-foundry/web-ui/button'
import { DialogFooter } from '@north-foundry/web-ui/dialog'
import { Spinner } from '@north-foundry/web-ui/spinner'

defineProps<{
  /**
   * What is deleted: an engine, or one of its versions.
   */
  name: string,

  /**
   * What happens to the checks and to the rules.
   */
  description: string,
  busy: boolean
}>()
const open = defineModel<boolean>('open', { required: true })
const emit = defineEmits<{ remove: [] }>()
const { t } = useI18n()
</script>

<template>
  <BusyDialog
    v-model:open="open"
    size="sm"
    :title="t('spam.removeTitle', { name })"
    :description="description"
    :busy="busy"
  >
    <DialogFooter>
      <Button
        variant="outline"
        :disabled="busy"
        @click="open = false"
      >
        {{ t('spam.cancel') }}
      </Button>
      <Button
        variant="destructive"
        :disabled="busy"
        @click="emit('remove')"
      >
        <Spinner
          v-if="busy"
          aria-hidden="true"
        />{{ t('spam.remove') }}
      </Button>
    </DialogFooter>
  </BusyDialog>
</template>
