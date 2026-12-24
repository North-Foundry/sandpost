<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import SelectField from '@/components/SelectField.vue'
import { LOCALE_NAMES, SUPPORTED_LOCALES, setLocale } from '@/i18n'

const { t, locale } = useI18n()
const options = SUPPORTED_LOCALES.map((language) => ({ value: language, label: LOCALE_NAMES[language], lang: language }))
</script>

<template>
  <SelectField
    :model-value="locale"
    :options="options"
    :aria-label="t('common.language')"
    size="sm"
    @update:model-value="setLocale"
  />
</template>
