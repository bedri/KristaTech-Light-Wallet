<script setup lang="ts">
import { onBeforeUnmount, onMounted } from 'vue';
import { useTheme } from '~/composables/useTheme';
import { useWalletI18n } from '~/composables/useWalletI18n';
import { initAccessibleFormValidation } from '~/utils/formAriaSync';

useTheme();
const { locale } = useWalletI18n();

let teardownValidation: (() => void) | null = null;

onMounted(() => {
  if (typeof document !== 'undefined') {
    document.documentElement.lang = locale.value;
    teardownValidation = initAccessibleFormValidation(document);
  }
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
});

onBeforeUnmount(() => {
  teardownValidation?.();
});
</script>

<template>
  <NuxtPage />
</template>
