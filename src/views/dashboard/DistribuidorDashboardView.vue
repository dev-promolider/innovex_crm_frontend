<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue'
import AppShell from '@/components/layout/AppShell.vue'
import { catalogoErrorMessage, useCatalogoDistribuidor, type PedidoCatalogo } from '@/composables/useCatalogoDistribuidor'
import { useWorkspaceCurrency } from '@/composables/useWorkspaceCurrency'
import PagoMovilCuotaDialog from '@/features/cuotas/components/PagoMovilCuotaDialog.vue'
import { useMiDeudaApi } from '@/features/cuotas/composables/useMiDeudaApi'
import { formatVencimiento } from '@/features/cuotas/utils'
import { estadosPedido } from '@/features/clientes/types'
import { formatDateTime } from '@/utils/formatters'

const { formatCurrency, ensureCurrencyLoaded } = useWorkspaceCurrency()
const { deuda, movimientos, isLoadingDeuda, deudaError, fetchMiDeuda } = useMiDeudaApi()
const { listarPedidos, obtenerEnlace } = useCatalogoDistribuidor()

const solicitados = shallowRef(0)
const recientes = shallowRef<PedidoCatalogo[]>([])
const isLoadingPedidos = shallowRef(true)
const pedidosError = shallowRef('')
const payOpen = shallowRef(false)
const copyMsg = shallowRef('')
const copyFailed = shallowRef(false)
let copyTimer: ReturnType<typeof setTimeout> | undefined

const cargando = computed(() => (isLoadingDeuda.value && !deuda.value) || isLoadingPedidos.value)
const periodo = computed(() => {
  const now = new Date()
  return `${now.toLocaleDateString('es', { month: 'long' })} ${now.getFullYear()}`
})
const ultimosMovimientos = computed(() => movimientos.value.slice(0, 5))

const limiteTone = computed(() => {
  const dias = deuda.value?.dias_restantes
  if (!deuda.value?.fecha_limite || dias === null || dias === undefined) return 'kpi-neutral'
  if (dias < 0) return 'kpi-red'
  if (dias <= 5) return 'kpi-orange'
  return 'kpi-green'
})
const limiteDetalle = computed(() => {
  const dias = deuda.value?.dias_restantes
  if (!deuda.value?.fecha_limite || dias === null || dias === undefined) return 'Sin fecha límite'
  if (dias < 0) return `Vencido hace ${Math.abs(dias)} ${Math.abs(dias) === 1 ? 'día' : 'días'}`
  if (dias === 0) return 'Vence hoy'
  return `Faltan ${dias} ${dias === 1 ? 'día' : 'días'}`
})

const dinero = (value: number | null | undefined) => formatCurrency(value, 'USD')

const credito = computed(() => {
  const d = deuda.value
  if (!d) return null
  const limite = Math.max(0, d.limite)
  const reservado = Math.max(0, d.reservado)
  const disponible = Math.max(0, d.disponible)
  const usado = Math.max(0, limite - disponible)
  const porPagar = Math.max(0, usado - reservado)
  const pct = (value: number) => (limite > 0 ? Math.min(100, (value / limite) * 100) : 0)
  return {
    limite,
    usado,
    segmentos: [
      { key: 'pagar', label: 'Entregado por pagar', value: porPagar, pct: pct(porPagar) },
      { key: 'reservado', label: 'Reservado', value: reservado, pct: pct(reservado) },
      { key: 'disponible', label: 'Disponible', value: disponible, pct: pct(disponible) },
    ],
  }
})

const tipoLabel = (tipo: string) =>
  ({
    cargo: 'Cargo por entrega de kit',
    entrega: 'Entrega de kit',
    pago: 'Pago recibido',
    recargo: 'Recargo por mora',
    ajuste: 'Ajuste',
  })[tipo.toLowerCase()] ?? tipo
const tipoClass = (tipo: string) => tipo.toLowerCase()
const signo = (tipo: string) => ({ pago: '-', cargo: '+', recargo: '+' })[tipo.toLowerCase()] ?? ''
const estadoLabel = (estado: string) => estadosPedido.find((item) => item.value === estado)?.label ?? estado

const loadPedidos = async () => {
  isLoadingPedidos.value = true
  pedidosError.value = ''
  try {
    const [porEntregar, ultimos] = await Promise.all([listarPedidos('solicitado', 1), listarPedidos('', 1)])
    solicitados.value = porEntregar.meta?.total ?? porEntregar.data.length
    recientes.value = [...ultimos.data]
      .sort((a, b) => (b.creado_en ?? '').localeCompare(a.creado_en ?? ''))
      .slice(0, 5)
  } catch (error) {
    pedidosError.value = catalogoErrorMessage(error)
  } finally {
    isLoadingPedidos.value = false
  }
}

const actualizar = () => Promise.all([fetchMiDeuda(), loadPedidos()])

const copiarEnlace = async () => {
  clearTimeout(copyTimer)
  copyFailed.value = false
  try {
    await navigator.clipboard.writeText(await obtenerEnlace())
    copyMsg.value = 'Enlace copiado'
  } catch (error) {
    copyFailed.value = true
    copyMsg.value = catalogoErrorMessage(error)
  }
  copyTimer = setTimeout(() => { copyMsg.value = '' }, 4000)
}

onMounted(() => {
  void ensureCurrencyLoaded()
  void actualizar()
})

onBeforeUnmount(() => clearTimeout(copyTimer))
</script>

<template>
  <AppShell :show-search="false">
    <template #breadcrumb>
      <span class="breadcrumb">Inicio · <strong>Dashboard</strong></span>
    </template>

    <div class="page-body">
      <div v-if="deudaError && !deuda" class="alert-error" role="alert">{{ deudaError }}<button type="button" class="alert-close" aria-label="Reintentar" @click="fetchMiDeuda">↻</button></div>
      <div v-if="copyMsg" class="alert-error" :class="{ 'alert-ok': !copyFailed }" role="status">{{ copyMsg }}<button type="button" class="alert-close" aria-label="Cerrar" @click="copyMsg = ''">✕</button></div>

      <div class="page-header">
        <div>
          <h1 class="page-title">Dashboard del distribuidor</h1>
          <p class="page-subtitle">Tu crédito, tus pedidos y tus pagos — {{ periodo }}</p>
        </div>
        <div class="page-actions">
          <button type="button" class="btn-outline" :disabled="cargando" @click="actualizar">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" :class="{ spin: cargando }"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 .49-4.5"/></svg>
            {{ cargando ? 'Actualizando...' : 'Actualizar' }}
          </button>
          <button type="button" class="btn-outline" :disabled="!deuda" @click="payOpen = true">Generar link de pago</button>
          <RouterLink class="btn-outline" :to="{ name: 'pedidos-catalogo' }">Ver mis pedidos</RouterLink>
          <button type="button" class="btn-primary" @click="copiarEnlace">
            <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><rect x="9" y="9" width="13" height="13" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/></svg>
            Copiar enlace de mi catálogo
          </button>
        </div>
      </div>

      <div v-if="isLoadingDeuda && !deuda" class="kpi-grid" aria-busy="true" aria-label="Cargando tu crédito">
        <div v-for="n in 4" :key="n" class="kpi-card kpi-neutral">
          <div class="kpi-info skel-col"><span class="skel skel-sm" /><span class="skel skel-lg" /></div>
          <div class="kpi-icon skel-circle" />
        </div>
      </div>
      <div v-else-if="deuda" class="kpi-grid">
        <div class="kpi-card kpi-blue">
          <div class="kpi-info">
            <span class="kpi-label">Disponible</span>
            <span class="kpi-value">{{ dinero(deuda.disponible) }}</span>
          </div>
          <div class="kpi-icon"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2"><path d="M20 12V8H6a2 2 0 0 1 0-4h12v4"/><path d="M4 6v12a2 2 0 0 0 2 2h14v-4"/><path d="M18 12a2 2 0 0 0 0 4h4v-4Z"/></svg></div>
        </div>
        <div class="kpi-card" :class="deuda.deuda_pendiente > 0 ? 'kpi-red' : 'kpi-neutral'">
          <div class="kpi-info">
            <span class="kpi-label">Por pagar ahora</span>
            <span class="kpi-value">{{ dinero(deuda.deuda_pendiente) }}</span>
          </div>
          <div class="kpi-icon"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg></div>
        </div>
        <div class="kpi-card kpi-orange">
          <div class="kpi-info">
            <span class="kpi-label">Deuda total</span>
            <span class="kpi-value">{{ dinero(deuda.deuda_total) }}</span>
          </div>
          <div class="kpi-icon"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2"><polyline points="23 18 13.5 8.5 8.5 13.5 1 6"/><polyline points="17 18 23 18 23 12"/></svg></div>
        </div>
        <div class="kpi-card" :class="limiteTone">
          <div class="kpi-info">
            <span class="kpi-label">Fecha límite</span>
            <span class="kpi-value">{{ formatVencimiento(deuda.fecha_limite) }}</span>
            <span class="kpi-sub">{{ limiteDetalle }}</span>
          </div>
          <div class="kpi-icon"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M16 2v4M8 2v4M3 10h18"/></svg></div>
        </div>
      </div>

      <div v-if="isLoadingDeuda && !deuda" class="chart-card" aria-busy="true" aria-label="Cargando crédito">
        <span class="skel skel-sm" /><span class="skel skel-bar" />
      </div>
      <div v-else-if="credito" class="chart-card">
        <div class="chart-header">
          <div>
            <h3 class="chart-title">Uso del crédito</h3>
            <p class="chart-subtitle">Crédito usado: {{ dinero(credito.usado) }} de {{ dinero(credito.limite) }} (límite)</p>
          </div>
        </div>
        <div
          class="credit-bar"
          role="img"
          :aria-label="`Crédito usado ${dinero(credito.usado)} de ${dinero(credito.limite)}`"
        >
          <span v-for="seg in credito.segmentos" :key="seg.key" class="credit-seg" :class="`credit-seg--${seg.key}`" :style="{ width: `${seg.pct}%` }" />
        </div>
        <ul class="credit-legend">
          <li v-for="seg in credito.segmentos" :key="seg.key">
            <span class="credit-dot" :class="`credit-seg--${seg.key}`" aria-hidden="true" />
            {{ seg.label }} <strong>{{ dinero(seg.value) }}</strong>
          </li>
        </ul>
      </div>

      <div class="charts-row">
        <div class="chart-card">
          <div class="chart-header">
            <div>
              <h3 class="chart-title">Pedidos de compradores</h3>
              <p class="chart-subtitle">Reservas y entregas de tu catálogo</p>
            </div>
            <RouterLink class="card-link" :to="{ name: 'pedidos-catalogo' }">Ver todos →</RouterLink>
          </div>

          <div v-if="pedidosError" class="empty-state-content">
            <span class="empty-state-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg></span>
            <span>{{ pedidosError }}</span>
            <button type="button" class="btn-outline" @click="loadPedidos">Reintentar</button>
          </div>
          <div v-else-if="isLoadingPedidos" aria-busy="true" aria-label="Cargando pedidos">
            <div class="insight-grid insight-grid--two"><div v-for="n in 2" :key="n" class="insight-item"><span class="skel skel-sm" /><span class="skel skel-lg" /></div></div>
            <span v-for="n in 3" :key="n" class="skel skel-row" />
          </div>
          <template v-else>
            <div class="insight-grid insight-grid--two">
              <div class="insight-item">
                <span class="insight-kicker">Por entregar</span>
                <strong>{{ solicitados }} {{ solicitados === 1 ? 'pedido' : 'pedidos' }}</strong>
              </div>
              <div class="insight-item">
                <span class="insight-kicker">Total reservado</span>
                <strong>{{ dinero(deuda?.reservado ?? 0) }}</strong>
              </div>
            </div>

            <div v-if="!recientes.length" class="empty-state-content">
              <span class="empty-state-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M6 2 3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4Z"/><path d="M3 6h18"/><path d="M16 10a4 4 0 0 1-8 0"/></svg></span>
              <span>Aún no tienes pedidos. Comparte tu catálogo para empezar.</span>
            </div>
            <ul v-else class="row-list">
              <li v-for="pedido in recientes" :key="pedido.id" class="row-item">
                <div class="row-main">
                  <strong>{{ pedido.codigo }}</strong>
                  <small>{{ pedido.creado_en ? formatDateTime(pedido.creado_en) : '—' }}</small>
                </div>
                <span class="badge" :class="`badge-${pedido.estado}`">{{ estadoLabel(pedido.estado) }}</span>
                <span class="row-amount">{{ dinero(pedido.total_referencial) }}</span>
              </li>
            </ul>
          </template>
        </div>

        <div class="chart-card">
          <div class="chart-header">
            <div>
              <h3 class="chart-title">Movimientos del crédito</h3>
              <p class="chart-subtitle">Últimos 5 movimientos</p>
            </div>
          </div>

          <div v-if="deudaError && !deuda" class="empty-state-content">
            <span class="empty-state-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M12 8v4M12 16h.01"/></svg></span>
            <span>{{ deudaError }}</span>
            <button type="button" class="btn-outline" @click="fetchMiDeuda">Reintentar</button>
          </div>
          <div v-else-if="isLoadingDeuda && !deuda" aria-busy="true" aria-label="Cargando movimientos">
            <span v-for="n in 5" :key="n" class="skel skel-row" />
          </div>
          <div v-else-if="!ultimosMovimientos.length" class="empty-state-content">
            <span class="empty-state-icon" aria-hidden="true"><svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M8 6h13M8 12h13M8 18h13"/><path d="M3 6h.01M3 12h.01M3 18h.01"/></svg></span>
            <span>Aún no tienes movimientos en tu crédito.</span>
          </div>
          <ul v-else class="row-list">
            <li v-for="(mov, index) in ultimosMovimientos" :key="mov.id ?? index" class="row-item">
              <span class="mov-icon" :class="`mov-${tipoClass(mov.tipo)}`" aria-hidden="true">
                <svg v-if="mov.tipo.toLowerCase() === 'pago'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 19V5M5 12l7-7 7 7"/></svg>
                <svg v-else-if="mov.tipo.toLowerCase() === 'entrega'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 8 12 3 3 8v8l9 5 9-5Z"/><path d="m3 8 9 5 9-5M12 13v8"/></svg>
                <svg v-else-if="mov.tipo.toLowerCase() === 'recargo'" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>
                <svg v-else viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2"><path d="M12 5v14M19 12l-7 7-7-7"/></svg>
              </span>
              <div class="row-main">
                <strong>{{ tipoLabel(mov.tipo) }}</strong>
                <small>{{ formatDateTime(mov.fecha) }}<template v-if="mov.referencia"> · Ref. {{ mov.referencia }}</template></small>
              </div>
              <div class="row-end">
                <span class="row-amount" :class="`amount-${tipoClass(mov.tipo)}`">{{ signo(mov.tipo) }}{{ dinero(mov.monto) }}</span>
                <small class="row-balance">Saldo: {{ dinero(mov.saldo_posterior) }}</small>
              </div>
            </li>
          </ul>
        </div>
      </div>
    </div>

    <PagoMovilCuotaDialog :open="payOpen" modo="deuda" :deuda="deuda" @close="payOpen = false" @paid="actualizar" />
  </AppShell>
</template>

<style scoped>
.page-body { padding:24px 24px 168px; display:flex; flex-direction:column; gap:16px; width:100%; box-sizing:border-box; }
.page-header { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:16px; }
.page-title { font-size:22px; font-weight:700; color:#1a1a1a; margin:0 0 2px; }
.page-subtitle { font-size:12px; color:#64748b; margin:0; }
.page-actions { display:flex; flex-wrap:wrap; gap:8px; }
.btn-outline { display:flex; align-items:center; gap:5px; padding:7px 14px; border:1.5px solid #ddd; border-radius:8px; background:white; font-size:12px; font-weight:600; color:#555; cursor:pointer; white-space:nowrap; text-decoration:none; }
.btn-outline:hover { border-color:#4ab8f5; color:#4ab8f5; }
.btn-outline:disabled { opacity:0.5; cursor:not-allowed; }
.btn-primary { display:flex; align-items:center; gap:5px; padding:7px 14px; border:none; border-radius:8px; background:linear-gradient(135deg,#4ab8f5,#1a6ab5); font-size:12px; font-weight:600; color:white; cursor:pointer; white-space:nowrap; }
.alert-error { background:#fef2f2; border:1px solid #fecaca; color:#991b1b; padding:12px 16px; border-radius:8px; display:flex; justify-content:space-between; align-items:center; font-size:13px; }
.alert-ok { background:#f0fdf4; border-color:#bbf7d0; color:#166534; }
.alert-close { background:none; border:none; cursor:pointer; font-size:16px; }
.kpi-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:16px; width:100%; }
.kpi-card { position:relative; overflow:hidden; border:1px solid #e2e8f0; border-radius:16px; padding:20px; display:flex; align-items:center; justify-content:space-between; color:#172b40; background:#fff; box-shadow:0 2px 8px rgba(15,23,42,0.06); min-width:0; min-height:104px; }
.kpi-card::before { content:""; position:absolute; inset:0 0 auto; height:3px; background:var(--kpi-accent); }
.kpi-blue { --kpi-accent:#2563eb; --kpi-icon-background:#eff6ff; }
.kpi-orange { --kpi-accent:#a85b08; --kpi-icon-background:#fff7ed; }
.kpi-red { --kpi-accent:#b42318; --kpi-icon-background:#fef2f2; }
.kpi-green { --kpi-accent:#15803d; --kpi-icon-background:#f0fdf4; }
.kpi-neutral { --kpi-accent:#64748b; --kpi-icon-background:#f1f5f9; }
.kpi-info { min-width:0; }
.kpi-label { display:block; margin-bottom:8px; color:#526579; font-size:11px; line-height:1.4; }
.kpi-value { display:block; color:#142337; font-size:30px; font-weight:700; line-height:1.15; font-variant-numeric:tabular-nums; overflow-wrap:anywhere; }
.kpi-sub { display:block; margin-top:4px; color:var(--kpi-accent); font-size:12px; font-weight:600; }
.kpi-icon { display:grid; place-items:center; width:48px; height:48px; margin-left:16px; flex:0 0 48px; border-radius:50%; color:var(--kpi-accent); background:var(--kpi-icon-background); }
.charts-row { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:16px; width:100%; }
.chart-card { background:#fff; border:1px solid #e2e8f0; border-radius:16px; padding:24px; box-shadow:0 2px 8px rgba(15,23,42,0.05); min-width:0; overflow:hidden; }
.chart-header { display:flex; justify-content:space-between; align-items:flex-start; margin-bottom:16px; gap:8px; flex-wrap:wrap; }
.chart-title { font-size:16px; font-weight:700; color:#172b40; margin:0 0 4px; }
.chart-subtitle { font-size:12px; line-height:1.5; color:#526579; margin:0; }
.card-link { color:#1d4ed8; font-size:12px; font-weight:600; text-decoration:none; }
.card-link:hover { text-decoration:underline; }
.insight-grid { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:12px; }
.insight-grid--two { grid-template-columns:repeat(2,minmax(0,1fr)); margin-bottom:12px; }
.insight-item { border:1px solid #e5edf6; border-radius:16px; padding:16px; background:#fbfdff; }
.insight-kicker { display:block; font-size:10px; font-weight:700; letter-spacing:0.08em; text-transform:uppercase; color:#1d4ed8; margin-bottom:8px; }
.insight-item strong { display:block; font-size:15px; color:#0f172a; }
.row-list { display:flex; flex-direction:column; margin:0; padding:0; list-style:none; }
.row-item { display:flex; align-items:center; gap:12px; padding:10px 0; border-bottom:1px solid #f3f4f6; }
.row-item:last-child { border-bottom:0; }
.row-main { display:flex; flex-direction:column; margin-right:auto; min-width:0; }
.row-main strong { font-size:13px; color:#172b40; }
.row-main small { font-size:11px; color:#526579; }
.row-amount { font-size:13px; font-weight:700; color:#172b40; white-space:nowrap; font-variant-numeric:tabular-nums; }
.row-end { display:flex; flex-direction:column; align-items:flex-end; }
.row-balance { font-size:11px; color:#94a3b8; }
.credit-bar { display:flex; height:14px; border-radius:999px; overflow:hidden; background:#e2e8f0; }
.credit-seg--pagar { background:#b42318; }
.credit-seg--reservado { background:#a85b08; }
.credit-seg--disponible { background:#2563eb; }
.credit-legend { display:flex; flex-wrap:wrap; gap:8px 20px; margin:12px 0 0; padding:0; list-style:none; font-size:11px; color:#526579; }
.credit-legend li { display:flex; align-items:center; gap:6px; }
.credit-legend strong { color:#172b40; }
.credit-dot { width:10px; height:10px; border-radius:50%; }
.skel-bar { height:14px; width:100%; margin-top:8px; border-radius:999px; }
.amount-pago { color:#15803d; }
.amount-cargo, .amount-recargo { color:#b42318; }
.mov-icon { display:grid; place-items:center; width:36px; height:36px; flex:0 0 36px; border-radius:50%; color:#456b8c; background:#eaf2f8; }
.mov-pago { color:#15803d; background:#f0fdf4; }
.mov-cargo, .mov-recargo { color:#b42318; background:#fef2f2; }
.mov-entrega { color:#2563eb; background:#eff6ff; }
.badge { display:inline-block; padding:3px 10px; border-radius:20px; font-size:10px; font-weight:600; white-space:nowrap; }
.badge-solicitado { background:#fef3c7; color:#b45309; }
.badge-confirmado { background:#dbeafe; color:#1e40af; }
.badge-entregado { background:#dcfce7; color:#166534; }
.badge-cancelado { background:#fee2e2; color:#b91c1c; }
.empty-state-content { display:grid; justify-items:center; align-content:center; gap:12px; min-height:136px; padding:16px; text-align:center; color:#526579; font-size:13px; }
.empty-state-icon { display:grid; place-items:center; width:48px; height:48px; border-radius:50%; color:#456b8c; background:#edf4fa; }
.skel { display:block; border-radius:6px; background:linear-gradient(90deg,#eef2f7 25%,#f8fafc 50%,#eef2f7 75%); background-size:200% 100%; animation:shimmer 1.2s infinite; }
.skel-col { flex:1; }
.skel-sm { width:45%; height:11px; margin-bottom:10px; }
.skel-lg { width:70%; height:26px; }
.skel-row { height:40px; margin-top:10px; }
.skel-circle { background:#eef2f7; }
.spin { animation:spin 0.7s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }
@keyframes shimmer { to { background-position:-200% 0; } }
.page-body :focus-visible { outline:3px solid #1d4ed8; outline-offset:3px; }
.btn-outline, .btn-primary { min-height:40px; }
@media (prefers-reduced-motion: reduce) {
  .page-body *, .page-body *::before, .page-body *::after {
    animation-duration:0.01ms !important;
    animation-iteration-count:1 !important;
    scroll-behavior:auto !important;
    transition-duration:0.01ms !important;
  }
}
@media (max-width:1100px) { .kpi-grid { grid-template-columns:repeat(2,1fr); } .charts-row { grid-template-columns:1fr; } }
@media (max-width:768px) { .page-body { padding:16px 16px 168px; gap:16px; } .page-title { font-size:18px; } .kpi-card { padding:16px; } .kpi-value { font-size:28px; } .chart-card { padding:16px; } }
@media (max-width:480px) { .kpi-grid, .insight-grid--two { grid-template-columns:1fr; } .page-header { flex-direction:column; align-items:flex-start; } .page-actions { width:100%; } }
</style>
