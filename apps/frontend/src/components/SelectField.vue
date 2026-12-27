<script setup lang="ts" generic="Value extends string, Option extends { value: Value; label: string; lang?: string; depth?: number }">
import type { HTMLAttributes } from 'vue'
import { computed, ref } from 'vue'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@north-foundry/web-ui/select'

defineOptions({ inheritAttrs: false })

/**
 * Stands in for an empty option value, which the select reserves for "nothing selected".
 */
const EMPTY = '\u0000'

const props = defineProps<{
  options: readonly Option[],
  size?: 'sm' | 'default',
  disabled?: boolean,
  class?: HTMLAttributes['class']
}>()
defineSlots<{
  /**
   * Draws an option, in the list and as the current choice; its label by default.
   */
  option?: (props: { option: Option }) => unknown
}>()
const model = defineModel<Value>({ required: true })

const open = ref(false)
const current = computed(() => props.options.find((option) => option.value === model.value))
const selected = computed({
  get: () => model.value || EMPTY,
  // Only `vue-tsc` sees that the generic value needs the assertion.
  // eslint-disable-next-line @typescript-eslint/no-unnecessary-type-assertion
  set: (value) => { model.value = (value === EMPTY ? '' : value) as Value }
})
</script>

<template>
  <Select
    v-model="selected"
    v-model:open="open"
    :disabled="disabled"
  >
    <SelectTrigger
      v-bind="$attrs"
      :size="size"
      :class="props.class"
    >
      <SelectValue>
        <slot
          v-if="current && props.class"
          name="option"
          :option="current"
        >
          {{ current.label }}
        </slot>
        <!-- Without a width of its own the field is as wide as its widest option, up to a limit: the
             list has the field's width, so neither changes with the choice. -->
        <span
          v-else-if="current"
          class="grid min-w-0 items-center"
        >
          <span class="col-start-1 row-start-1 flex min-w-0 items-center gap-2">
            <slot
              name="option"
              :option="current"
            >
              {{ current.label }}
            </slot>
          </span>
          <span
            v-for="option in options"
            :key="option.value"
            class="invisible col-start-1 row-start-1 flex h-0 max-w-64 items-center gap-2 overflow-hidden pe-2"
            aria-hidden="true"
          >
            <slot
              name="option"
              :option="option"
            >
              {{ option.label }}
            </slot>
          </span>
        </span>
      </SelectValue>
    </SelectTrigger>
    <SelectContent>
      <SelectItem
        v-for="option in options"
        :key="option.value"
        :value="option.value || EMPTY"
        :lang="option.lang"
        :text-value="option.label"
        :style="option.depth ? { paddingInlineStart: `${0.5 + option.depth * 0.875}rem` } : undefined"
      >
        <slot
          name="option"
          :option="option"
        >
          {{ option.label }}
        </slot>
      </SelectItem>
    </SelectContent>
  </Select>
</template>
