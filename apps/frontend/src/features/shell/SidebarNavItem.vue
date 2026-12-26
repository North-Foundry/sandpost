<script setup lang="ts">
import { useSlots, type Component } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { Droppable } from '@north-foundry/web-ui/draggable'
import { SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, useSidebar } from '@north-foundry/web-ui/sidebar'

const props = defineProps<{
  to: RouteLocationRaw,
  icon: Component,
  label: string,
  active?: boolean,

  /**
   * Secondary text shown in the native tooltip, such as an inbox address.
   */
  hint?: string,

  /**
   * Short count shown at the trailing edge, such as unread mail.
   */
  badge?: string,

  /**
   * Spoken description of the badge, such as "12 unread".
   */
  badgeLabel?: string,

  /**
   * What the item stands for when something is dragged onto it; leave it out where nothing can be dropped.
   */
  dropTarget?: unknown
}>()
const slots = useSlots()
const { isMobile, setOpenMobile } = useSidebar()

/**
 * Close the mobile drawer once a destination is chosen.
 */
function navigated(): void {
  if (isMobile.value) setOpenMobile(false)
}
</script>

<template>
  <Droppable
    as-child
    :value="props.dropTarget"
    :disabled="props.dropTarget === undefined"
  >
    <SidebarMenuItem>
      <SidebarMenuButton
        as-child
        :tooltip="props.label"
        :is-active="props.active"
      >
        <RouterLink
          :to="props.to"
          :aria-current="props.active ? 'page' : undefined"
          :title="props.hint"
          @click="navigated"
        >
          <component
            :is="props.icon"
            aria-hidden="true"
          />
          <span>{{ props.label }}<span
            v-if="props.badge && props.badgeLabel"
            class="sr-only"
          >, {{ props.badgeLabel }}</span></span>
        </RouterLink>
      </SidebarMenuButton>
      <!--
        The badge and the action share the trailing edge, so the badge moves aside while the action shows: on hover, on
        focus or with its menu open, and always on narrow screens.
      -->
      <SidebarMenuBadge
        v-if="props.badge"
        aria-hidden="true"
        :class="slots.action && 'transition-transform duration-200 ease-out max-md:right-7 md:group-focus-within/menu-item:-translate-x-6 md:group-hover/menu-item:-translate-x-6 md:group-has-aria-expanded/menu-item:-translate-x-6'"
      >
        {{ props.badge }}
      </SidebarMenuBadge>
      <!--
        The icon rail hides the badge, so a dot at the icon's corner keeps the count noticeable.
      -->
      <span
        v-if="props.badge"
        class="pointer-events-none absolute top-0.5 right-0.5 hidden size-2 rounded-full bg-primary group-data-[collapsible=icon]:block"
        aria-hidden="true"
      />
      <slot name="action" />
    </SidebarMenuItem>
  </Droppable>
</template>
