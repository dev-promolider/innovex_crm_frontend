<script setup lang="ts">
import { useWorkspaceCurrency } from '@/composables/useWorkspaceCurrency'
import type { CatalogBreakdown, OriginMetrics } from '@/features/analytics/composables/useAnalyticsApi'

defineProps<{ data: CatalogBreakdown; ticket?: boolean }>()
const { formatCurrency } = useWorkspaceCurrency()

const formatMetrics = (value: OriginMetrics, ticket: boolean) => ticket
  ? value.cantidad > 0 ? formatCurrency(value.monto / value.cantidad) : '—'
  : `${value.cantidad.toLocaleString('es-ES')} · ${formatCurrency(value.monto)}`
</script>

<template>
  <div v-if="data.por_origen && data.combinado" class="catalog-breakdown">
    <span>Ventas: {{ formatMetrics(data.por_origen.venta, !!ticket) }}</span>
    <span>Catálogo: {{ formatMetrics(data.por_origen.catalogo, !!ticket) }}</span>
    <strong>Combinado: {{ formatMetrics(data.combinado, !!ticket) }}</strong>
  </div>
</template>

<style scoped>
.catalog-breakdown {
  display: flex;
  flex-direction: column;
  gap: 3px;
  color: #64748b;
  font-size: 11px;
  line-height: 1.4;
  overflow-wrap: anywhere;
}

.catalog-breakdown strong {
  color: #334155;
}
</style>
