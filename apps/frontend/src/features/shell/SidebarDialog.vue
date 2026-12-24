<script setup lang="ts">
/**
 * `BusyDialog` on the shared library's dialog, for the sidebar alone. It goes away once `BusyDialog`
 * moves to the library with the pages that use it.
 */
import { useI18n } from 'vue-i18n'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@north-foundry/ui/dialog'

defineProps<{ title: string; description: string; busy?: boolean }>()
const { t } = useI18n()
const open = defineModel<boolean>('open', { required: true })
</script>

<template>
  <Dialog :open="open" @update:open="!busy && (open = $event)">
    <DialogContent
      class="max-h-[calc(100dvh-2rem)] overflow-y-auto"
      :close-label="t('common.close')"
      :show-close-button="!busy"
      @escape-key-down="busy && $event.preventDefault()"
      @pointer-down-outside="busy && $event.preventDefault()"
    >
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription>{{ description }}</DialogDescription>
      </DialogHeader>
      <slot />
    </DialogContent>
  </Dialog>
</template>
