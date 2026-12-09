<script setup lang="ts">
import { computed } from 'vue'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'
import DashboardView from './DashboardView.vue'
import DistribuidorDashboardView from './DistribuidorDashboardView.vue'

const { isActiveDistributor, workspaceRole } = useAuthenticatedSession()

// Distribuidor activo sin rol de administración; el resto ve el dashboard administrativo.
const isDistributorOnly = computed(() => isActiveDistributor.value && workspaceRole.value.length === 0)
</script>

<template>
  <DistribuidorDashboardView v-if="isDistributorOnly" />
  <DashboardView v-else />
</template>
