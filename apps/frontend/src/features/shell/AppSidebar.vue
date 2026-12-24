<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Sidebar, SidebarContent, SidebarFooter, SidebarRail, SidebarSeparator } from '@north-foundry/ui/sidebar'
import { cn } from '@/lib/utils'
import AdministrationNav from './AdministrationNav.vue'
import MailNavigation from './MailNavigation.vue'
import PersonaNavigation from './PersonaNavigation.vue'
import UserMenu from './UserMenu.vue'
import { useTheme } from '@/composables/useTheme'

const { t } = useI18n()
const { isDark } = useTheme()
</script>

<template>
  <!--
    Sits below the shell header, which holds the brand and toggle; collapsing leaves an icon rail.
    The scheme class dresses it in the North Foundry palette while the pages keep the previous one.
  -->
  <Sidebar
    collapsible="icon"
    :class="cn('top-12 h-[calc(100svh-3rem)]', isDark ? 'dark' : 'paper')"
    :label="t('common.sidebar')"
    :description="t('common.mobileSidebar')"
  >
    <SidebarContent>
      <MailNavigation />
      <PersonaNavigation />
      <AdministrationNav />
    </SidebarContent>
    <SidebarSeparator />
    <SidebarFooter>
      <UserMenu />
    </SidebarFooter>
    <SidebarRail :label="t('common.toggleSidebar')" />
  </Sidebar>
</template>
