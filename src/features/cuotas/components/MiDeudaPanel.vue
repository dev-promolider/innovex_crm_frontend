<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue'
import ApiErrorState from '@/components/shared/ApiErrorState.vue'
import { useWorkspaceCurrency } from '@/composables/useWorkspaceCurrency'
import { formatDateTime } from '@/utils/formatters'
import type { MiDeuda, MovimientoDeuda } from '../types'
import { diasLabel, formatVencimiento } from '../utils'

const props = defineProps<{
  deuda: MiDeuda | null
  movimientos: MovimientoDeuda[]
  isLoading: boolean
  error: string
  movimientosLoading: boolean
  movimientosError: string
  pagoEnProceso: boolean
}>()
const emit = defineEmits<{ pagar: []; retry: []; retryMovimientos: [] }>()
const { formatCurrency } = useWorkspaceCurrency()
const filtro = shallowRef('')
const pagina = shallowRef(1)
const porPagina = 10
const filtrados = computed(() => filtro.value ? props.movimientos.filter(m => m.tipo === filtro.value) : props.movimientos)
const paginas = computed(() => Math.max(1, Math.ceil(filtrados.value.length / porPagina)))
const visibles = computed(() => filtrados.value.slice((pagina.value - 1) * porPagina, pagina.value * porPagina))
const tipos = computed(() => [...new Set(props.movimientos.map(m => m.tipo))].sort())
watch([filtro, () => props.movimientos], () => { pagina.value = 1 })

const tone = computed(() => {
  const d = props.deuda
  if (!d?.fecha_limite) return ''
  if (d.estado === 'vencida' || (d.dias_restantes != null && d.dias_restantes < 0)) return 'bad'
  if (d.estado === 'por_vencer' || (d.dias_restantes != null && d.dias_restantes <= 5)) return 'warn'
  return 'ok'
})
const tipoLabel = (tipo: string) => ({ cargo: 'Cargo', entrega: 'Entrega', pago: 'Pago', recargo: 'Recargo', ajuste: 'Ajuste' })[tipo.toLowerCase()] ?? tipo
const signo = (tipo: string) => {
  if (tipo.toLowerCase() === 'pago') return '−'
  if (['cargo', 'entrega', 'recargo'].includes(tipo.toLowerCase())) return '+'
  return ''
}
const segmentos = computed(() => {
  const d = props.deuda
  if (!d) return []
  return [
    { nombre: 'Entregado por pagar', valor: d.entregado_por_pagar, color: 'entregado' },
    { nombre: 'Reservado', valor: d.reservado, color: 'reservado' },
    { nombre: 'Disponible', valor: d.disponible, color: 'disponible' },
  ]
})
const ancho = (valor: number) => props.deuda && props.deuda.limite > 0 ? `${Math.max(0, Math.min(100, valor / props.deuda.limite * 100))}%` : '0%'
</script>

<template>
  <section class="md" aria-labelledby="md-title">
    <div v-if="isLoading && !deuda" class="md-skeleton" aria-busy="true" aria-label="Cargando tu crédito"><span v-for="n in 6" :key="n" /></div>
    <ApiErrorState v-else-if="error && !deuda" :message="error" @retry="emit('retry')" />
    <template v-else-if="deuda">
      <ApiErrorState v-if="error" :message="error" @retry="emit('retry')" />
      <div class="md-card" :class="tone && `md-card--${tone}`">
        <div class="md-head">
          <h2 id="md-title">Mi crédito</h2>
          <button type="button" class="md-pay" :disabled="deuda.deuda_total <= 0 || pagoEnProceso" @click="emit('pagar')">Pagar mi crédito</button>
        </div>
        <div class="md-progress" role="img" :aria-label="segmentos.map(s => `${s.nombre}: ${formatCurrency(s.valor, 'USD')}`).join(', ')">
          <span v-for="s in segmentos" :key="s.color" :class="s.color" :style="{ width: ancho(s.valor) }" />
        </div>
        <div class="md-legend"><span v-for="s in segmentos" :key="s.color"><i :class="s.color" />{{ s.nombre }}</span></div>
        <div class="md-grid">
          <div><span>Límite</span><strong>{{ formatCurrency(deuda.limite, 'USD') }}</strong></div>
          <div><span>Entregado por pagar</span><strong>{{ formatCurrency(deuda.entregado_por_pagar, 'USD') }}</strong></div>
          <div><span>Reservado</span><strong>{{ formatCurrency(deuda.reservado, 'USD') }}</strong></div>
          <div><span>Disponible</span><strong>{{ formatCurrency(deuda.disponible, 'USD') }}</strong></div>
          <div><span>Recargos por mora</span><strong>{{ deuda.recargos_pendientes == null ? 'No disponible' : formatCurrency(deuda.recargos_pendientes, 'USD') }}</strong></div>
          <div><span>Deuda total</span><strong>{{ formatCurrency(deuda.deuda_total, 'USD') }}</strong></div>
          <div><span>Por pagar ahora</span><strong>{{ formatCurrency(deuda.deuda_pendiente, 'USD') }}</strong></div>
          <div><span>Fecha límite</span><strong :class="tone">{{ formatVencimiento(deuda.fecha_limite) }}</strong><small v-if="deuda.fecha_limite && deuda.dias_restantes != null && deuda.estado !== 'vencida'" :class="tone">{{ diasLabel(deuda.dias_restantes) }}</small><small v-else-if="deuda.estado === 'vencida'" class="bad">Vencido</small></div>
        </div>
      </div>
      <div class="md-head"><h3>Historial de movimientos</h3><label>Tipo <select v-model="filtro"><option value="">Todos</option><option v-for="tipo in tipos" :key="tipo" :value="tipo">{{ tipoLabel(tipo) }}</option></select></label></div>
      <div v-if="movimientosLoading" class="md-skeleton" aria-busy="true" aria-label="Cargando movimientos"><span v-for="n in 4" :key="n" /></div>
      <ApiErrorState v-else-if="movimientosError" :message="movimientosError" @retry="emit('retryMovimientos')" />
      <p v-else-if="!filtrados.length" class="md-empty">{{ filtro ? 'No hay movimientos de este tipo.' : 'Aún no tienes movimientos.' }}</p>
      <template v-else>
        <div class="md-table-wrap"><table class="md-table">
          <thead><tr><th>Fecha</th><th>Tipo</th><th>Descripción</th><th>Referencia</th><th>Monto</th><th>Saldo posterior</th></tr></thead>
          <tbody><tr v-for="(mov, index) in visibles" :key="mov.id ?? index">
            <td>{{ formatDateTime(mov.fecha) }}</td><td><span class="md-badge" :class="mov.tipo.toLowerCase()">{{ tipoLabel(mov.tipo) }}</span></td>
            <td>{{ mov.descripcion || '—' }}</td><td>{{ mov.referencia || '—' }}</td>
            <td :class="signo(mov.tipo) === '−' ? 'ok' : signo(mov.tipo) === '+' ? 'bad' : ''">{{ signo(mov.tipo) }}{{ formatCurrency(Math.abs(mov.monto), 'USD') }}</td>
            <td>{{ formatCurrency(mov.saldo_posterior, 'USD') }}</td>
          </tr></tbody>
        </table></div>
        <nav class="md-pager" aria-label="Páginas de movimientos"><button :disabled="pagina <= 1" @click="pagina--">Anterior</button><span>Página {{ pagina }} de {{ paginas }}</span><button :disabled="pagina >= paginas" @click="pagina++">Siguiente</button></nav>
      </template>
    </template>
  </section>
</template>

<style scoped>
.md { display:flex; flex-direction:column; gap:16px; min-width:0; }
.md-card { padding:20px; border:1px solid #dbe3ef; border-left-width:4px; border-radius:12px; background:white; }
.md-card--ok { border-left-color:#16a34a; } .md-card--warn { border-left-color:#d97706; } .md-card--bad { border-left-color:#dc2626; }
.md-head { display:flex; align-items:center; flex-wrap:wrap; gap:12px; justify-content:space-between; }
.md-head h2, .md-head h3 { margin:0; font-size:18px; }
.md-head label { color:#475569; font-size:13px; } .md-head select { margin-left:6px; padding:8px; border:1px solid #dbe3ef; border-radius:8px; background:white; }
.md-pay { padding:9px 16px; border:0; border-radius:8px; background:#1768b8; color:white; font-weight:600; cursor:pointer; } .md-pay:disabled { opacity:.5; cursor:not-allowed; }
.md-progress { display:flex; overflow:hidden; width:100%; height:12px; margin:18px 0 8px; border-radius:8px; background:#e2e8f0; }
.entregado { background:#ef4444; } .reservado { background:#f59e0b; } .disponible { background:#22c55e; }
.md-legend { display:flex; flex-wrap:wrap; gap:12px; margin-bottom:18px; color:#475569; font-size:12px; } .md-legend span { display:flex; align-items:center; gap:5px; } .md-legend i { width:9px; height:9px; border-radius:50%; }
.md-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:16px; } .md-grid div { display:flex; flex-direction:column; gap:4px; min-width:0; } .md-grid span,.md-grid small { color:#64748b; font-size:12px; } .md-grid strong { font-size:17px; overflow-wrap:anywhere; }
.ok { color:#166534 !important; } .warn { color:#92400e !important; } .bad { color:#b91c1c !important; }
.md-empty { padding:24px; text-align:center; color:#64748b; border:1px dashed #dbe3ef; border-radius:10px; }
.md-table-wrap { overflow-x:auto; border:1px solid #dbe3ef; border-radius:10px; background:white; } .md-table { width:100%; border-collapse:collapse; font-size:13px; } .md-table th,.md-table td { padding:11px 12px; text-align:left; border-bottom:1px solid #eef2f7; white-space:nowrap; } .md-table th { color:#64748b; font-size:11px; text-transform:uppercase; }
.md-badge { display:inline-block; padding:4px 8px; border-radius:999px; background:#e2e8f0; color:#334155; } .md-badge.pago { background:#dcfce7; color:#166534; } .md-badge.cargo,.md-badge.entrega,.md-badge.recargo { background:#fee2e2; color:#b91c1c; }
.md-pager { display:flex; justify-content:center; align-items:center; gap:12px; font-size:13px; } .md-pager button { padding:7px 12px; border:1px solid #dbe3ef; border-radius:8px; background:white; } .md-pager button:disabled { opacity:.5; }
.md-skeleton { display:grid; grid-template-columns:repeat(3,1fr); gap:12px; padding:20px; border-radius:12px; background:white; } .md-skeleton span { height:32px; border-radius:6px; background:#e2e8f0; }
@media(max-width:700px) { .md-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
</style>
