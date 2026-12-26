<script setup lang="ts">
/**
 * The message list beside the open message, with a line between them that resizes both. A window too
 * narrow for the two shows one at a time.
 */
import { nextTick, useTemplateRef } from 'vue'
import { useI18n } from 'vue-i18n'
import { useMediaQuery, useResizeObserver } from '@vueuse/core'
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from '@north-foundry/web-ui/resizable'
import { MINIMUM_LIST_WIDTH, MINIMUM_MESSAGE_SHARE, useMessageListWidth } from './useMessageListWidth'

defineProps<{
  /**
   * Whether a window with room for one pane shows the message instead of the list.
   */
  messageOpen: boolean
}>()

/**
 * How far an arrow key moves the line, in percent of the space.
 */
const KEYBOARD_STEP = 2

const { t } = useI18n()
const { width, remember } = useMessageListWidth()
const sideBySide = useMediaQuery('(min-width: 1024px)')
const container = useTemplateRef<HTMLElement>('container')
const listPanel = useTemplateRef<InstanceType<typeof ResizablePanel> & {
  /**
   * Read the panel's current width in pixels.
   */
  getSize: () => number,

  /**
   * Give the panel a width in pixels, within the limits of both panels.
   */
  resize: (size: number) => void
}>('listPanel')

/**
 * Keep the width reached by dragging the line or with the keyboard.
 */
function rememberWidth(): void {
  if (sideBySide.value && listPanel.value) remember(listPanel.value.getSize())
}

/**
 * The panels only shrink to fit a smaller window: give the list its chosen width back when there is
 * room again. The group measures itself first, on the same resize.
 */
useResizeObserver(container, () => {
  void nextTick(() => { if (sideBySide.value) listPanel.value?.resize(width.value) })
})
</script>

<template>
  <div
    ref="container"
    class="h-full min-h-0"
  >
    <ResizablePanelGroup
      direction="horizontal"
      :keyboard-resize-by="KEYBOARD_STEP"
    >
      <ResizablePanel
        ref="listPanel"
        size-unit="px"
        :default-size="width"
        :min-size="MINIMUM_LIST_WIDTH"
        :class="messageOpen && 'max-lg:hidden'"
      >
        <slot name="list" />
      </ResizablePanel>
      <!-- The line lights up under the pointer like the edge of the sidebar. -->
      <ResizableHandle
        class="z-10 after:w-0.5 data-[state=drag]:after:bg-sidebar-border data-[state=hover]:after:bg-sidebar-border max-lg:hidden"
        :aria-label="t('mail.list.resize')"
        :disabled="!sideBySide"
        @dragging="!$event && rememberWidth()"
        @keyup="rememberWidth"
      />
      <ResizablePanel
        :min-size="MINIMUM_MESSAGE_SHARE"
        :class="!messageOpen && 'max-lg:hidden'"
      >
        <slot name="message" />
      </ResizablePanel>
    </ResizablePanelGroup>
  </div>
</template>
