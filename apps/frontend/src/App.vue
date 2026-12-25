<template><RouterView /></template>

<script setup lang="ts">
import { RouterView } from 'vue-router'
import { useTheme } from '@/composables/useTheme'

/*
 * Keep the appearance applied for as long as the app runs.
 */
useTheme()
</script>
