<script setup lang="ts">
import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { useSandpostClient } from '@/runtime/client'
import { Alert, AlertDescription } from '@north-foundry/web-ui/alert'
import { Button } from '@north-foundry/web-ui/button'
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@north-foundry/web-ui/card'
import { Field, FieldDescription, FieldGroup, FieldLabel } from '@north-foundry/web-ui/field'
import { Checkbox } from '@north-foundry/web-ui/checkbox'
import { Input } from '@north-foundry/web-ui/input'
import { Spinner } from '@north-foundry/web-ui/spinner'
import AuthLayout from '@/layouts/AuthLayout.vue'

const client = useSandpostClient()
const router = useRouter()
const { t } = useI18n()
const email = ref('')
const password = ref('')
const rememberMe = ref(typeof window !== 'undefined' && window.sandpost?.runtime === 'electron')
const error = ref('')
const submitting = ref(false)

/**
 * Authenticates the owner and opens the mail interface.
 */
async function submitLogin(): Promise<void> {
  error.value = ''
  submitting.value = true
  try {
    await client.login({ email: email.value.trim(), password: password.value, rememberMe: rememberMe.value })
    await router.replace({ name: 'mail' })
  }
  catch {
    error.value = t('auth.login.failed')
  }
  finally {
    submitting.value = false
  }
}
</script>

<template>
  <AuthLayout :label="t('auth.login.ariaLabel')">
    <Card
      as="form"
      size="lg"
      :aria-busy="submitting"
      @submit.prevent="submitLogin"
    >
      <CardHeader class="text-center">
        <CardTitle as="h1">{{ t('auth.login.title') }}</CardTitle>
        <CardDescription>{{ t('auth.login.description') }}</CardDescription>
      </CardHeader>
      <CardContent class="flex flex-col gap-5">
        <Alert
          v-if="error"
          variant="destructive"
          role="alert"
        >
          <AlertDescription>{{ error }}</AlertDescription>
        </Alert>
        <FieldGroup>
          <Field :data-disabled="submitting">
            <FieldLabel for="login-email">{{ t('auth.common.email') }}</FieldLabel>
            <Input
              id="login-email"
              v-model="email"
              name="email"
              type="email"
              autocomplete="username"
              :disabled="submitting"
              required
            />
          </Field>
          <Field :data-disabled="submitting">
            <FieldLabel for="login-password">{{ t('auth.common.password') }}</FieldLabel>
            <Input
              id="login-password"
              v-model="password"
              name="password"
              type="password"
              autocomplete="current-password"
              minlength="12"
              maxlength="1024"
              aria-describedby="login-password-policy"
              :disabled="submitting"
              required
            />
            <FieldDescription id="login-password-policy">{{ t('auth.common.passwordPolicy') }}</FieldDescription>
          </Field>
          <Field
            orientation="horizontal"
            :data-disabled="submitting"
          >
            <Checkbox
              id="login-remember-me"
              v-model="rememberMe"
              :disabled="submitting"
            />
            <FieldLabel for="login-remember-me">{{ t('auth.login.rememberMe') }}</FieldLabel>
          </Field>
        </FieldGroup>
      </CardContent>
      <CardFooter>
        <Button
          class="w-full"
          size="lg"
          type="submit"
          :disabled="submitting"
        >
          <Spinner
            v-if="submitting"
            aria-hidden="true"
          />
          {{ submitting ? t('auth.login.submitting') : t('auth.login.submit') }}
        </Button>
      </CardFooter>
    </Card>
  </AuthLayout>
</template>
