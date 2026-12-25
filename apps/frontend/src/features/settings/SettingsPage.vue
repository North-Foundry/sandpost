<script setup lang="ts">
import { MonitorIcon, MoonIcon, SunIcon } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useStorage } from '@vueuse/core'
import LanguageSelector from '@/components/LanguageSelector.vue'
import { Switch } from '@north-foundry/ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@north-foundry/ui/toggle-group'
import { COLOR_MODES, useTheme } from '@/composables/useTheme'
import { SPLASH_STORAGE_KEY } from '@/features/splash/playSplash'
import SettingRow from './SettingRow.vue'

const { t } = useI18n()
const { mode } = useTheme()

/**
 * Only the desktop app has an opening animation.
 */
const hasSplash = window.sandpost !== undefined
const splash = useStorage(SPLASH_STORAGE_KEY, true)

const modeIcons = { auto: MonitorIcon, light: SunIcon, dark: MoonIcon }

/**
 * Apply a mode; pressing the active one again clears the toggle group, which keeps the mode.
 */
function chooseMode(value: unknown): void {
  mode.value = COLOR_MODES.find((choice) => choice === value) ?? mode.value
}
</script>

<template>
  <div class="min-h-0 flex-1 overflow-y-auto">
    <div class="mx-auto flex max-w-2xl flex-col gap-6 p-4 sm:p-6">
      <div class="flex flex-col gap-1">
        <h1 class="text-lg font-semibold tracking-tight">{{ t('settings.title') }}</h1>
        <p class="text-sm text-muted-foreground">{{ t('settings.description') }}</p>
      </div>

      <section class="flex flex-col gap-2" aria-labelledby="settings-appearance">
        <h2 id="settings-appearance" class="text-sm font-medium text-muted-foreground">{{ t('settings.appearance') }}</h2>
        <div class="divide-y rounded-md border bg-card text-card-foreground">
          <SettingRow :title="t('settings.mode')" :hint="t('settings.modeHint')" v-slot="{ hintIdentifier }">
            <ToggleGroup type="single" :model-value="mode" :aria-label="t('settings.mode')" :aria-describedby="hintIdentifier" @update:model-value="chooseMode">
              <ToggleGroupItem v-for="option in COLOR_MODES" :key="option" :value="option">
                <component :is="modeIcons[option]" aria-hidden="true" />{{ t(`settings.modes.${option}`) }}
              </ToggleGroupItem>
            </ToggleGroup>
          </SettingRow>
          <SettingRow v-if="hasSplash" :title="t('settings.splash')" :hint="t('settings.splashHint')" v-slot="{ hintIdentifier }">
            <Switch v-model="splash" :aria-label="t('settings.splash')" :aria-describedby="hintIdentifier" />
          </SettingRow>
        </div>
      </section>

      <section class="flex flex-col gap-2" aria-labelledby="settings-general">
        <h2 id="settings-general" class="text-sm font-medium text-muted-foreground">{{ t('settings.general') }}</h2>
        <div class="rounded-md border bg-card text-card-foreground">
          <SettingRow :title="t('common.language')"><LanguageSelector /></SettingRow>
        </div>
      </section>
    </div>
  </div>
</template>
