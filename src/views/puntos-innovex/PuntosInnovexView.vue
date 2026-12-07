<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppShell from '@/components/layout/AppShell.vue'
import PuntosInnovexPage from '@/features/puntos-globales/components/PuntosInnovexPage.vue'

const { t } = useI18n()
</script>

<template>
  <AppShell :show-search="false">
    <template #breadcrumb>
      <span class="breadcrumb">{{ t('common.home') }} · <strong>{{ t('globalPoints.breadcrumb') }}</strong></span>
    </template>

    <PuntosInnovexPage />
  </AppShell>
</template>
