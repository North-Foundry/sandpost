<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, type DialogContentVariants } from '@north-foundry/web-ui/dialog'
import { useMenuModal } from '@/runtime/menuCommands'

defineProps<{ title: string, description: string, busy?: boolean, size?: DialogContentVariants['size'] }>()
const { t } = useI18n()
const open = defineModel<boolean>('open', { required: true })
useMenuModal(() => open.value)

/**
 * Focus the first form control on open, rather than a tab or button that precedes it.
 */
function focusFirstControl(event: Event): void {
  const control = (event.target as HTMLElement | null)?.querySelector<HTMLElement>('input:not(:disabled, [type="hidden"]), textarea:not(:disabled)')
  if (!control) return
  event.preventDefault()
  control.focus()
}
</script>

<template>
  <Dialog
    :open="open"
    @update:open="!busy && (open = $event)"
  >
    <DialogContent
      :size="size"
      :close-label="t('common.close')"
      :show-close-button="!busy"
      @open-auto-focus="focusFirstControl"
      @escape-key-down="busy && $event.preventDefault()"
      @pointer-down-outside="busy && $event.preventDefault()"
    >
      <DialogHeader>
        <DialogTitle>{{ title }}</DialogTitle>
        <DialogDescription class="whitespace-pre-line">{{ description }}</DialogDescription>
      </DialogHeader>
      <slot />
    </DialogContent>
  </Dialog>
</template>
