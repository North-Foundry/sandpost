<script setup lang="ts">
/**
 * A sidebar entry that opens the pages it groups: nested rows under it, or a menu beside the icon rail, where the
 * library hides nested rows.
 */
import { computed, ref, watch, type Component } from 'vue'
import { RouterLink, type RouteLocationRaw } from 'vue-router'
import { ChevronRightIcon } from '@lucide/vue'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@north-foundry/web-ui/collapsible'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuTrigger
} from '@north-foundry/web-ui/dropdown-menu'
import {
  SidebarMenuBadge, SidebarMenuButton, SidebarMenuItem, SidebarMenuSub, SidebarMenuSubButton, SidebarMenuSubItem, useSidebar
} from '@north-foundry/web-ui/sidebar'

interface NavGroupItem {
  name: string,
  to: RouteLocationRaw,
  icon: Component,
  label: string,
  active?: boolean,

  /**
   * Short mark shown at the trailing edge, such as a service that is not running.
   */
  badge?: string
}

const props = defineProps<{
  icon: Component,
  label: string,
  items: NavGroupItem[],

  /**
   * Spoken description of the items' badges.
   */
  badgeLabel?: string
}>()
const { state, isMobile, setOpenMobile } = useSidebar()

const rail = computed(() => state.value === 'collapsed' && !isMobile.value)
const active = computed(() => props.items.some((item) => item.active))
const badge = computed(() => props.items.find((item) => item.badge)?.badge)
const open = ref(active.value)

/*
 * Arriving at a page from elsewhere, such as the desktop menu, shows its row.
 */
watch(active, (value) => {
  if (value) open.value = true
})

/**
 * Close the mobile drawer once a destination is chosen.
 */
function navigated(): void {
  if (isMobile.value) setOpenMobile(false)
}
</script>

<template>
  <SidebarMenuItem v-if="rail">
    <DropdownMenu>
      <DropdownMenuTrigger
        as-child
        data-slot="sidebar-menu-button"
      >
        <SidebarMenuButton
          :tooltip="props.label"
          :is-active="active"
        >
          <component
            :is="props.icon"
            aria-hidden="true"
          />
          <span>{{ props.label }}<template v-if="badge && props.badgeLabel">, {{ props.badgeLabel }}</template></span>
        </SidebarMenuButton>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        side="right"
        align="start"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{{ props.label }}</DropdownMenuLabel>
          <DropdownMenuItem
            v-for="item in props.items"
            :key="item.name"
            as-child
          >
            <RouterLink
              :to="item.to"
              :aria-current="item.active ? 'page' : undefined"
            >
              <component
                :is="item.icon"
                aria-hidden="true"
              />
              {{ item.label }}
              <span
                v-if="item.badge"
                class="ml-auto"
              ><span aria-hidden="true">{{ item.badge }}</span><span class="sr-only">, {{ props.badgeLabel }}</span></span>
            </RouterLink>
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
    <span
      v-if="badge"
      class="pointer-events-none absolute top-0.5 right-0.5 size-2 rounded-full bg-primary"
      aria-hidden="true"
    />
  </SidebarMenuItem>
  <Collapsible
    v-else
    v-model:open="open"
    as-child
  >
    <SidebarMenuItem>
      <CollapsibleTrigger as-child>
        <!--
          Closed, the entry stands for the page on screen and for the marks of its rows.
        -->
        <SidebarMenuButton :is-active="active && !open">
          <component
            :is="props.icon"
            aria-hidden="true"
          />
          <span class="min-w-0 flex-1 truncate">{{ props.label }}<span
            v-if="badge && !open && props.badgeLabel"
            class="sr-only"
          >, {{ props.badgeLabel }}</span></span>
          <ChevronRightIcon
            :class="['motion-safe:transition-transform motion-safe:duration-200', open && 'rotate-90']"
            aria-hidden="true"
          />
        </SidebarMenuButton>
      </CollapsibleTrigger>
      <SidebarMenuBadge
        v-if="badge && !open"
        class="right-7"
        aria-hidden="true"
      >
        {{ badge }}
      </SidebarMenuBadge>
      <CollapsibleContent class="pt-1">
        <SidebarMenuSub>
          <SidebarMenuSubItem
            v-for="item in props.items"
            :key="item.name"
          >
            <SidebarMenuSubButton
              as-child
              :is-active="item.active"
            >
              <RouterLink
                :to="item.to"
                :aria-current="item.active ? 'page' : undefined"
                @click="navigated"
              >
                <component
                  :is="item.icon"
                  aria-hidden="true"
                />
                <span class="min-w-0 flex-1 truncate">{{ item.label }}</span>
                <span
                  v-if="item.badge"
                  class="text-micro font-medium"
                ><span aria-hidden="true">{{ item.badge }}</span><span class="sr-only">, {{ props.badgeLabel }}</span></span>
              </RouterLink>
            </SidebarMenuSubButton>
          </SidebarMenuSubItem>
        </SidebarMenuSub>
      </CollapsibleContent>
    </SidebarMenuItem>
  </Collapsible>
</template>
