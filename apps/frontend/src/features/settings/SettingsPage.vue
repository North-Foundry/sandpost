<script setup lang="ts">
import { computed } from 'vue'
import { MinusIcon, MonitorIcon, MoonIcon, PlusIcon, SunIcon } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { useStorage } from '@vueuse/core'
import { themes } from '@north-foundry/web-ui/themes'
import LanguageSelector from '@/components/LanguageSelector.vue'
import SelectField from '@/components/SelectField.vue'
import { Button } from '@north-foundry/web-ui/button'
import { ButtonGroup, ButtonGroupText } from '@north-foundry/web-ui/button-group'
import { Switch } from '@north-foundry/web-ui/switch'
import { ToggleGroup, ToggleGroupItem } from '@north-foundry/web-ui/toggle-group'
import { COLOR_MODES, useTheme } from '@/composables/useTheme'
import { useZoom } from '@/composables/useZoom'
import { useNotificationSetting } from '@/runtime/notifications'
import { SPLASH_STORAGE_KEY } from '@/features/splash/playSplash'
import SettingRow from './SettingRow.vue'

const { t } = useI18n()
const { accent, chooseAccent, chooseTheme, mode, theme } = useTheme()

/**
 * Only the desktop app has an opening animation and a size of its own; browsers have their zoom.
 */
const isDesktop = window.sandpost !== undefined
const zoom = isDesktop ? useZoom() : null
const splash = useStorage(SPLASH_STORAGE_KEY, true)

const { enabled: notificationsEnabled, obstacle: notificationObstacle, setEnabled: setNotificationsEnabled } = useNotificationSetting()

const modeIcons = { auto: MonitorIcon, light: SunIcon, dark: MoonIcon }
const themeOptions = themes.map(({ value, name }) => ({ value, label: name }))
const accentOptions = computed(() => (theme.value.accents ?? []).map(({ value, name }) => ({ value, label: name })))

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
        <div class="divide-y rounded border bg-card text-card-foreground">
          <SettingRow :title="t('settings.mode')" :hint="theme.schemes === false ? t('settings.modeFixed', { theme: theme.name }) : t('settings.modeHint')" v-slot="{ hintIdentifier }">
            <ToggleGroup type="single" :model-value="mode" :disabled="theme.schemes === false" :aria-label="t('settings.mode')" :aria-describedby="hintIdentifier" @update:model-value="chooseMode">
              <ToggleGroupItem v-for="option in COLOR_MODES" :key="option" :value="option">
                <component :is="modeIcons[option]" aria-hidden="true" />{{ t(`settings.modes.${option}`) }}
              </ToggleGroupItem>
            </ToggleGroup>
          </SettingRow>
          <SettingRow :title="t('settings.theme')">
            <SelectField :model-value="theme.value" :options="themeOptions" class="w-52" :aria-label="t('settings.theme')" @update:model-value="chooseTheme">
              <template #option="{ option }">
                <span class="flex items-center gap-2">
                  <span
                    :data-theme-sample="option.value"
                    class="grid h-5 w-6 shrink-0 place-items-center rounded-sm border bg-(--sample-ground) text-[11px] leading-none font-semibold text-(--sample-ink)"
                    aria-hidden="true"
                  >Aa</span>
                  {{ option.label }}
                </span>
              </template>
            </SelectField>
          </SettingRow>
          <SettingRow v-if="accent" :title="t('settings.accent')">
            <SelectField :model-value="accent.value" :options="accentOptions" class="w-52" :aria-label="t('settings.accent')" @update:model-value="chooseAccent">
              <template #option="{ option }">
                <span class="flex items-center gap-2">
                  <span :data-theme-sample="theme.value" :data-accent-sample="option.value" class="mx-1 size-4 shrink-0 rounded-full border bg-(--sample-accent)" aria-hidden="true" />
                  {{ option.label }}
                </span>
              </template>
            </SelectField>
          </SettingRow>
          <SettingRow v-if="zoom" :title="t('settings.zoom')" :hint="t('settings.zoomHint')" v-slot="{ hintIdentifier }">
            <!--
              At either end the button stays focusable, so the keyboard does not lose its place.
            -->
            <ButtonGroup :aria-label="t('settings.zoom')" :aria-describedby="hintIdentifier">
              <Button
                variant="outline" size="icon" :aria-label="t('settings.zoomOut')"
                :aria-disabled="!zoom.smaller.value" :class="!zoom.smaller.value && 'opacity-50'" @click="zoom.zoomOut"
              ><MinusIcon /></Button>
              <ButtonGroupText role="status" class="w-16 justify-center tabular-nums">{{ zoom.level.value }}%</ButtonGroupText>
              <Button
                variant="outline" size="icon" :aria-label="t('settings.zoomIn')"
                :aria-disabled="!zoom.larger.value" :class="!zoom.larger.value && 'opacity-50'" @click="zoom.zoomIn"
              ><PlusIcon /></Button>
            </ButtonGroup>
          </SettingRow>
          <SettingRow v-if="isDesktop" :title="t('settings.splash')" :hint="t('settings.splashHint')" v-slot="{ hintIdentifier }">
            <Switch v-model="splash" :aria-label="t('settings.splash')" :aria-describedby="hintIdentifier" />
          </SettingRow>
        </div>
      </section>

      <section class="flex flex-col gap-2" aria-labelledby="settings-general">
        <h2 id="settings-general" class="text-sm font-medium text-muted-foreground">{{ t('settings.general') }}</h2>
        <div class="divide-y rounded border bg-card text-card-foreground">
          <SettingRow :title="t('settings.notifications')" :hint="t(`settings.notificationHints.${notificationObstacle ?? 'available'}`)" v-slot="{ hintIdentifier }">
            <Switch
              :model-value="notificationsEnabled"
              :disabled="notificationObstacle !== null"
              :aria-label="t('settings.notifications')"
              :aria-describedby="hintIdentifier"
              @update:model-value="setNotificationsEnabled"
            />
          </SettingRow>
          <SettingRow :title="t('common.language')"><LanguageSelector /></SettingRow>
        </div>
      </section>
    </div>
  </div>
</template>
