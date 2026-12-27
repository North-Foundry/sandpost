<script setup lang="ts">
import { ChevronDownIcon } from '@lucide/vue'
import { useI18n } from 'vue-i18n'
import { Alert, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@north-foundry/web-ui/card'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@north-foundry/web-ui/collapsible'
import { Field, FieldError, FieldGroup, FieldLabel } from '@north-foundry/web-ui/field'
import { Input } from '@north-foundry/web-ui/input'
import { Spinner } from '@north-foundry/web-ui/spinner'

defineProps<{ busy: boolean, error: string, keyError: string }>()
const setupKey = defineModel<string>({ required: true })
const { t } = useI18n()
const emit = defineEmits<{
  /**
   * Submit the entered setup key to the owning setup page.
   */
  submit: []
}>()
</script>

<template>
  <Card
    as="form"
    size="lg"
    class="setup-key-form"
    :aria-busy="busy"
    @submit.prevent="emit('submit')"
  >
    <CardHeader class="text-center">
      <CardTitle as="h1">{{ t('auth.setup.keyTitle') }}</CardTitle>
      <CardDescription>{{ t('auth.setup.keyDescription') }}</CardDescription>
    </CardHeader>
    <CardContent class="flex flex-col gap-5">
      <Alert
        v-if="error"
        variant="destructive"
      >
        <AlertDescription>{{ error }}</AlertDescription>
      </Alert>
      <FieldGroup>
        <Field
          :data-invalid="Boolean(keyError)"
          :data-disabled="busy"
        >
          <FieldLabel for="setup-key">{{ t('auth.setup.keyLabel') }}</FieldLabel>
          <Input
            id="setup-key"
            v-model="setupKey"
            class="font-mono"
            name="setupKey"
            autocomplete="off"
            autocapitalize="none"
            :spellcheck="false"
            :disabled="busy"
            :aria-invalid="Boolean(keyError)"
            :aria-describedby="keyError ? 'setup-key-error' : undefined"
            required
          />
          <FieldError
            v-if="keyError"
            id="setup-key-error"
          >
            {{ keyError }}
          </FieldError>
        </Field>
      </FieldGroup>
    </CardContent>
    <CardFooter class="flex-col gap-4">
      <Button
        class="w-full"
        size="lg"
        type="submit"
        :disabled="busy"
      >
        <Spinner
          v-if="busy"
          aria-hidden="true"
        />
        {{ busy ? t('auth.common.checking') : t('auth.common.continue') }}
      </Button>
      <Collapsible>
        <CollapsibleTrigger as-child>
          <Button
            class="group w-full"
            variant="ghost"
            size="sm"
            type="button"
          >
            {{ t('auth.setup.keyHelp') }}
            <ChevronDownIcon
              class="transition-transform group-data-[state=open]:rotate-180"
              aria-hidden="true"
            />
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent class="flex flex-col gap-3 text-control leading-relaxed text-muted-foreground">
          <p>{{ t('auth.setup.keyHelpDescription') }}</p>
          <p><strong class="font-medium text-foreground">{{ t('auth.setup.docker') }}:</strong> {{ t('auth.setup.dockerHelp') }}</p>
          <p><strong class="font-medium text-foreground">{{ t('auth.setup.cli') }}:</strong> {{ t('auth.setup.cliHelp') }}</p>
        </CollapsibleContent>
      </Collapsible>
    </CardFooter>
  </Card>
</template>
