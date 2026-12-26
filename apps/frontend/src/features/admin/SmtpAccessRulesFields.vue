<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import { computed } from 'vue'
import type { SmtpMechanism } from '@/api/contracts'
import { SMTP_MECHANISMS } from '@/api/admin'
import { Alert, AlertDescription } from '@north-foundry/web-ui/alert'
import { Checkbox } from '@north-foundry/web-ui/checkbox'
import { Field, FieldContent, FieldDescription, FieldError, FieldLabel, FieldLegend, FieldSet } from '@north-foundry/web-ui/field'

const props = defineProps<{
  /**
   * Prefix for element ids, so two instances never collide.
   */
  idPrefix: string,
  disabled?: boolean,

  /**
   * Whether the server can offer TLS at all; without it a TLS-only access cannot sign in.
   */
  encryptionAvailable: boolean
}>()
const requiresEncryption = defineModel<boolean>('requiresEncryption', { required: true })
const { t } = useI18n()
const mechanisms = defineModel<SmtpMechanism[]>('mechanisms', { required: true })

const MECHANISM_DETAILS: Record<SmtpMechanism, { label: string, description: string }> = {
  plain: { label: 'PLAIN', description: 'admin.smtp.mechanism.plain' },
  login: { label: 'LOGIN', description: 'admin.smtp.mechanism.login' }
}

const noMechanism = computed(() => mechanisms.value.length === 0)

/**
 * Add or remove one mechanism, keeping the canonical order.
 */
function setMechanism(mechanism: SmtpMechanism, allowed: boolean): void {
  const next = new Set(mechanisms.value)
  if (allowed) next.add(mechanism)
  else next.delete(mechanism)
  mechanisms.value = SMTP_MECHANISMS.filter((candidate) => next.has(candidate))
}
</script>

<template>
  <FieldSet>
    <FieldLegend variant="label">{{ t('admin.smtp.auth') }}</FieldLegend>
    <Field
      orientation="horizontal"
      :data-disabled="props.disabled"
    >
      <Checkbox
        :id="`${props.idPrefix}-requires-encryption`"
        :model-value="requiresEncryption"
        :disabled="props.disabled"
        @update:model-value="requiresEncryption = $event === true"
      />
      <FieldContent>
        <FieldLabel :for="`${props.idPrefix}-requires-encryption`">{{ t('admin.smtp.requireTls') }}</FieldLabel>
        <FieldDescription>
          {{ t('admin.smtp.tlsHint') }}
        </FieldDescription>
      </FieldContent>
    </Field>
    <Alert
      v-if="requiresEncryption && !props.encryptionAvailable"
      variant="destructive"
    >
      <AlertDescription>
        {{ t('admin.smtp.noCertificate') }}
      </AlertDescription>
    </Alert>
    <Field
      v-for="mechanism in SMTP_MECHANISMS"
      :key="mechanism"
      orientation="horizontal"
      :data-disabled="props.disabled"
    >
      <Checkbox
        :id="`${props.idPrefix}-mechanism-${mechanism}`"
        :model-value="mechanisms.includes(mechanism)"
        :disabled="props.disabled"
        @update:model-value="setMechanism(mechanism, $event === true)"
      />
      <FieldContent>
        <FieldLabel :for="`${props.idPrefix}-mechanism-${mechanism}`">{{ t('admin.smtp.allowMechanism', { mechanism: MECHANISM_DETAILS[mechanism].label }) }}</FieldLabel>
        <FieldDescription>{{ t(MECHANISM_DETAILS[mechanism].description) }}</FieldDescription>
      </FieldContent>
    </Field>
    <FieldError v-if="noMechanism">{{ t('admin.smtp.allowAtLeastOne') }}</FieldError>
  </FieldSet>
</template>
