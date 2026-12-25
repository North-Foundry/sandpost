<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { Sidebar, SidebarContent, SidebarFooter, SidebarRail, SidebarSeparator } from '@north-foundry/web-ui/sidebar'
import AdministrationNav from './AdministrationNav.vue'
import MailNavigation from './MailNavigation.vue'
import PersonaNavigation from './PersonaNavigation.vue'
import UserMenu from './UserMenu.vue'

const { t } = useI18n()
</script>

<template>
  <!--
    Sits below the shell header, which holds the brand and toggle; collapsing leaves an icon rail.
  -->
  <Sidebar
    collapsible="icon"
    class="top-12 h-[calc(100svh-3rem)]"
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
