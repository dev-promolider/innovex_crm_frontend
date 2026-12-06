<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue'
import AppShell from '@/components/layout/AppShell.vue'
import DistributorOnlyNotice from '@/components/shared/DistributorOnlyNotice.vue'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'
import { useWorkspaceCurrency } from '@/composables/useWorkspaceCurrency'
import MiDeudaPanel from '@/features/cuotas/components/MiDeudaPanel.vue'
import PagoCreditoDialog from '@/features/cuotas/components/PagoCreditoDialog.vue'
import { useMiDeudaApi } from '@/features/cuotas/composables/useMiDeudaApi'
import { useMovimientosCredito } from '@/features/cuotas/composables/useMovimientosCredito'
import type { IntentoCredito } from '@/features/cuotas/typesPagoCredito'
import { formatDateTime } from '@/utils/formatters'

const { isActiveDistributor, empresaId, userEmail } = useAuthenticatedSession()
const { formatCurrency } = useWorkspaceCurrency()
const { deuda, isLoadingDeuda, deudaError, fetchMiDeuda } = useMiDeudaApi({ incluirMovimientos: false })
const { movimientos, isLoading: movimientosLoading, error: movimientosError, fetchMovimientos } = useMovimientosCredito()
const dialogOpen = shallowRef(false)
const seleccionado = shallowRef<IntentoCredito | null>(null)
const intentos = shallowRef<IntentoCredito[]>([])
const storageError = shallowRef('')
const tab = shallowRef<'credito' | 'pagos'>('credito')
const pendiente = computed(() => intentos.value.find(p => p.estado === 'pendiente') ?? null)
const storageKey = computed(() => `credito-intentos:${empresaId.value}:${userEmail.value}`)
const labels = { pendiente: 'Pendiente', pagado: 'Pagado', fallido: 'Fallido', expirado: 'Expirado' }

function cargarIntentos() {
  try {
    if (!userEmail.value || !empresaId.value) throw new Error('Falta el contexto de la cuenta')
    if (localStorage.getItem(`${storageKey.value}:iniciando`)) {
      storageError.value = 'Hay un intento cuyo resultado se desconoce. Contacta a soporte antes de iniciar otro pago.'
    }
    const raw = localStorage.getItem(storageKey.value)
    if (!raw) return
    const data: unknown = JSON.parse(raw)
    if (!Array.isArray(data)) throw new Error('Historial local inválido')
    intentos.value = data.filter((p): p is IntentoCredito =>
      p && typeof p === 'object' && Number.isInteger(p.id) && p.id > 0 &&
      typeof p.fecha === 'string' && ['pendiente', 'pagado', 'fallido', 'expirado'].includes(p.estado))
  } catch (e) {
    console.error('No se pudo leer el historial local de pagos', e)
    storageError.value = 'No se pudo recuperar el historial local. Consulta con soporte antes de iniciar otro pago.'
  }
}

function actualizarIntento(intento: IntentoCredito) {
  intentos.value = [intento, ...intentos.value.filter(p => p.id !== intento.id)]
  seleccionado.value = intento
  try {
    localStorage.setItem(storageKey.value, JSON.stringify(intentos.value.map(p => ({ ...p, paymentUrl: null, comprobante: null }))))
  } catch (e) {
    console.error('No se pudo guardar el identificador del pago', e)
    storageError.value = 'No se pudo guardar el pago en este dispositivo. Conserva su identificador y consulta con soporte si cierras esta página.'
  }
}

function inicioRegistrado() {
  if (storageError.value) return
  try {
    localStorage.removeItem(`${storageKey.value}:iniciando`)
  } catch (e) {
    console.error('No se pudo actualizar el estado del inicio del pago', e)
    storageError.value = 'No se pudo guardar el estado del pago. Conserva su identificador y consulta con soporte.'
  }
}

function abrir(intento: IntentoCredito | null) {
  seleccionado.value = intento
  dialogOpen.value = true
}

function onPaid() {
  void fetchMiDeuda()
  void fetchMovimientos()
}

onMounted(() => {
  if (!isActiveDistributor.value) return
  cargarIntentos()
  void fetchMiDeuda()
  void fetchMovimientos()
  const pago = new URLSearchParams(window.location.search).get('pago')
  if (pago && /^\d+$/.test(pago) && Number.isSafeInteger(Number(pago)) && Number(pago) > 0) {
    const id = Number(pago)
    const intento = intentos.value.find(p => p.id === id) ?? { id, fecha: '', monto: null, estado: 'pendiente' as const, referencia: null, comprobante: null, paymentUrl: null }
    actualizarIntento(intento)
    abrir(intento)
  }
})
</script>

<template>
  <AppShell :show-search="false">
    <template #breadcrumb><span class="breadcrumb">Inicio · <strong>Mi crédito y pagos</strong></span></template>
    <div v-if="!isActiveDistributor" class="page-body"><DistributorOnlyNotice /></div>
    <div v-else class="page-body">
      <header class="page-header"><div><h1 class="page-title">Mi crédito y pagos</h1><p class="page-subtitle">Consulta tu crédito, tu deuda y tus pagos.</p></div></header>
      <div v-if="storageError" class="alert error" role="alert">{{ storageError }}</div>
      <div v-if="pendiente" class="alert warning" role="status"><span>Tienes un pago en proceso <small>(ID {{ pendiente.id }})</small></span><button type="button" @click="abrir(pendiente)">Ver estado</button></div>
      <nav class="tabs" aria-label="Secciones de crédito">
        <button type="button" :aria-current="tab === 'credito' ? 'page' : undefined" :class="{ active: tab === 'credito' }" @click="tab = 'credito'">Mi crédito</button>
        <button type="button" :aria-current="tab === 'pagos' ? 'page' : undefined" :class="{ active: tab === 'pagos' }" @click="tab = 'pagos'">Mis pagos</button>
      </nav>
      <MiDeudaPanel v-if="tab === 'credito'" :deuda="deuda" :movimientos="movimientos" :is-loading="isLoadingDeuda" :error="deudaError" :movimientos-loading="movimientosLoading" :movimientos-error="movimientosError" :pago-en-proceso="!!pendiente || !!storageError" @pagar="abrir(null)" @retry="fetchMiDeuda" @retry-movimientos="fetchMovimientos" />
      <section v-else aria-labelledby="pagos-title" class="pagos">
        <h2 id="pagos-title">Mis pagos</h2>
        <p class="muted">Solo se muestran los intentos registrados en este dispositivo; el historial completo no está disponible en el servidor.</p>
        <p v-if="!intentos.length" class="empty">No hay intentos de pago registrados en este dispositivo.</p>
        <div v-else class="table-wrap"><table>
          <thead><tr><th>Fecha</th><th>Monto</th><th>Estado</th><th>Referencia</th><th>Comprobante</th><th></th></tr></thead>
          <tbody><tr v-for="p in intentos" :key="p.id">
            <td>{{ p.fecha ? formatDateTime(p.fecha) : 'No disponible' }}</td><td>{{ p.monto == null ? 'No disponible' : formatCurrency(p.monto, 'USD') }}</td>
            <td><span class="badge" :class="p.estado">{{ labels[p.estado] }}</span></td><td>{{ p.referencia || '—' }}</td>
            <td><a v-if="p.comprobante" :href="p.comprobante" target="_blank" rel="noopener noreferrer">Ver comprobante</a><span v-else>—</span></td>
            <td><button type="button" class="link" @click="abrir(p)">Ver estado</button></td>
          </tr></tbody>
        </table></div>
      </section>
    </div>
    <PagoCreditoDialog :open="dialogOpen" :deuda="deuda" :intento="seleccionado" :storage-key="storageKey" :storage-error="storageError" @close="dialogOpen = false" @cambio="actualizarIntento" @iniciado="inicioRegistrado" @paid="onPaid" />
  </AppShell>
</template>

<style scoped>
.page-body { padding:24px 24px 168px; display:flex; flex-direction:column; gap:16px; width:100%; box-sizing:border-box; }
.page-header { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:16px; }
.page-title { font-size:22px; font-weight:700; color:#1a1a1a; margin:0 0 2px; } .page-subtitle { font-size:12px; color:#64748b; margin:0; }
.breadcrumb { color:#64748b; font-size:12px; } .alert { display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; padding:12px 14px; border:1px solid; border-radius:10px; font-size:14px; } .warning { background:#fffbeb; color:#92400e; border-color:#fde68a; } .error { background:#fef2f2; color:#b91c1c; border-color:#fecaca; } .alert button { padding:7px 12px; border:1px solid currentColor; border-radius:8px; background:white; color:inherit; font-weight:600; cursor:pointer; }
.tabs { display:flex; gap:8px; border-bottom:1px solid #dbe3ef; } .tabs button { padding:10px 12px; border:0; border-bottom:2px solid transparent; background:transparent; color:#64748b; font-weight:600; cursor:pointer; } .tabs .active { border-bottom-color:#1768b8; color:#1768b8; }
.pagos { display:flex; flex-direction:column; gap:12px; min-width:0; } .pagos h2 { margin:0; font-size:18px; } .muted { margin:0; color:#64748b; font-size:13px; } .empty { padding:24px; text-align:center; color:#64748b; border:1px dashed #dbe3ef; border-radius:10px; }
.table-wrap { overflow-x:auto; border:1px solid #dbe3ef; border-radius:10px; background:white; } table { width:100%; border-collapse:collapse; font-size:13px; } th,td { padding:11px 12px; text-align:left; border-bottom:1px solid #eef2f7; white-space:nowrap; } th { color:#64748b; font-size:11px; text-transform:uppercase; } a,.link { color:#1768b8; } .link { border:0; background:none; text-decoration:underline; cursor:pointer; font:inherit; }
.badge { display:inline-block; padding:4px 8px; border-radius:999px; background:#fef3c7; color:#92400e; } .badge.pagado { background:#dcfce7; color:#166534; } .badge.fallido { background:#fee2e2; color:#b91c1c; } .badge.expirado { background:#e2e8f0; color:#475569; }
@media(max-width:768px) { .page-body { padding:16px 16px 168px; } .page-title { font-size:18px; } }
@media(max-width:480px) { .page-header { flex-direction:column; align-items:flex-start; } }
</style>
