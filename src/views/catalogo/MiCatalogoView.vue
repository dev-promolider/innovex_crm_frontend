<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { CalendarDays, Check, ClipboardList, Link2, Package, QrCode, Wallet } from 'lucide-vue-next'
import AppShell from '@/components/layout/AppShell.vue'
import AppModal from '@/components/shared/AppModal.vue'
import ApiErrorState from '@/components/shared/ApiErrorState.vue'
import DistributorOnlyNotice from '@/components/shared/DistributorOnlyNotice.vue'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'
import apiClient from '@/app/apiClient'
import { catalogoErrorMessage, useCatalogoDistribuidor, type CampanaMovil, type PedidoCatalogo } from '@/composables/useCatalogoDistribuidor'
import { useMiDeudaApi } from '@/features/cuotas/composables/useMiDeudaApi'
import { formatVencimiento } from '@/features/cuotas/utils'
import { formatCurrency, formatDateTime } from '@/utils/formatters'

interface KitCatalogo {
  kit_id: number
  nombre: string
  stock_disponible: number
}
interface CampanaIncluida {
  id: number
  nombre: string
  vigencia_inicio: string | null
  vigencia_fin: string | null
  kits: KitCatalogo[]
  visible: boolean
  motivoNoVisible: string | null
}

const { isActiveDistributor } = useAuthenticatedSession()
const { obtenerEnlace, regenerarEnlace, listarCampanas, listarPedidos } = useCatalogoDistribuidor()
const { deuda, isLoadingDeuda, deudaError, fetchMiDeuda } = useMiDeudaApi({ incluirMovimientos: false })
const url = ref('')
const loading = ref(true)
const loadError = ref('')
const actionError = ref('')
const successMsg = ref('')
const copied = ref(false)
const copiedCampanaId = ref<number | null>(null)
const confirmOpen = ref(false)
const regenerating = ref(false)
const qrDataUrl = ref('')
const showQr = ref(true)
const qrError = ref('')
const campanas = ref<CampanaIncluida[]>([])
const campanasLoading = ref(false)
const campanasError = ref('')
const campanaQr = ref<CampanaIncluida | null>(null)
const campanaQrData = ref('')
const campanaQrError = ref('')
const pedidos = ref<PedidoCatalogo[]>([])
const porEntregar = ref<number | null>(null)
const pedidosLoading = ref(true)
const pedidosError = ref('')
const pasos = [
  { estado: 'solicitado', label: 'Solicitado' },
  { estado: 'confirmado', label: 'Confirmado' },
  { estado: 'entregado', label: 'Entregado' },
] as const
let copyTimer: ReturnType<typeof setTimeout> | undefined
let campanaCopyTimer: ReturnType<typeof setTimeout> | undefined
let catalogoRequest = 0
let qrRequest = 0
let campanaQrRequest = 0

const creditoUsado = computed(() => deuda.value ? Math.max(0, deuda.value.limite - deuda.value.disponible) : 0)
const creditProgress = computed(() => deuda.value && deuda.value.limite > 0
  ? Math.min(100, Math.max(0, creditoUsado.value / deuda.value.limite * 100))
  : 0)
const whatsappHref = computed(() => `https://wa.me/?text=${encodeURIComponent(`Hola, te comparto mi catálogo de INNOVEX: ${url.value}`)}`)
const enlaceCampana = (id: number) => {
  const link = new URL(url.value)
  link.searchParams.set('campana', String(id))
  return link.toString()
}
const nombreComprador = (pedido: PedidoCatalogo) =>
  pedido.comprador ? `${pedido.comprador.nombres} ${pedido.comprador.apellidos}`.trim() || 'Comprador' : 'Comprador no disponible'
const whatsappPedido = (pedido: PedidoCatalogo) => {
  const telefono = pedido.comprador?.telefono?.replace(/\D/g, '')
  if (!telefono) return ''
  return `https://wa.me/${telefono}?text=${encodeURIComponent(`Hola ${nombreComprador(pedido)}, sobre tu pedido ${pedido.codigo}…`)}`
}
const pasoActual = (pedido: PedidoCatalogo) => pasos.findIndex(paso => paso.estado === pedido.estado)
const vigencia = (campana: CampanaIncluida) => {
  if (campana.vigencia_inicio && campana.vigencia_fin) return `${formatVencimiento(campana.vigencia_inicio)} – ${formatVencimiento(campana.vigencia_fin)}`
  if (campana.vigencia_inicio) return `Desde ${formatVencimiento(campana.vigencia_inicio)}`
  if (campana.vigencia_fin) return `Hasta ${formatVencimiento(campana.vigencia_fin)}`
  return 'Vigencia no disponible'
}

const motivoNoVisible = (campana: CampanaMovil) => {
  if (campana.estado_vigencia === 'programada' && campana.fecha_inicio) {
    return `Empieza el ${formatVencimiento(campana.fecha_inicio.slice(0, 10))}`
  }
  if (campana.estado_vigencia === 'vencida') return 'Vencida'
  if (campana.motivo_no_visible) return campana.motivo_no_visible
  return 'Sin stock: solicita el kit para venderla'
}

const loadCampanas = async () => {
  const request = ++catalogoRequest
  let slug: string
  try {
    slug = new URL(url.value).pathname.replace(/\/+$/, '').split('/').pop() ?? ''
    if (!slug) throw new Error('El enlace del catálogo no contiene un identificador')
  } catch (error) {
    console.error('No se pudo interpretar el enlace del catálogo', error)
    campanasError.value = 'No pudimos interpretar el enlace del catálogo. Inténtalo de nuevo.'
    return
  }
  campanasLoading.value = true
  campanasError.value = ''
  try {
    const [publico, disponibles] = await Promise.all([
      apiClient.get<{ data: { campanas: Omit<CampanaIncluida, 'visible' | 'motivoNoVisible'>[] } }>(`/public/catalogo/${encodeURIComponent(slug)}`),
      listarCampanas(),
    ])
    if (request === catalogoRequest) {
      const visibles = new Map(publico.data.data.campanas.map(campana => [campana.id, campana]))
      campanas.value = disponibles.filter(campana => campana.estado === 'activa').map(campana => {
        const visible = visibles.get(campana.id)
        if (visible) return { ...visible, visible: true, motivoNoVisible: null }
        return {
          id: campana.id,
          nombre: campana.nombre,
          vigencia_inicio: campana.fecha_inicio?.slice(0, 10) ?? null,
          vigencia_fin: campana.fecha_fin?.slice(0, 10) ?? null,
          kits: [],
          visible: false,
          motivoNoVisible: motivoNoVisible(campana),
        }
      })
    }
  } catch (error) {
    if (request === catalogoRequest) {
      console.error('No se pudieron cargar las campañas del catálogo', error)
      campanasError.value = 'No pudimos cargar las campañas de tu catálogo. Inténtalo de nuevo.'
    }
  } finally {
    if (request === catalogoRequest) campanasLoading.value = false
  }
}

const loadPedidos = async () => {
  pedidosLoading.value = true
  pedidosError.value = ''
  try {
    const [recientes, solicitados, confirmados] = await Promise.all([
      listarPedidos('', 1), listarPedidos('solicitado', 1), listarPedidos('confirmado', 1),
    ])
    pedidos.value = recientes.data.slice(0, 10)
    porEntregar.value = solicitados.meta && confirmados.meta ? solicitados.meta.total + confirmados.meta.total : null
  } catch (error) {
    pedidosError.value = catalogoErrorMessage(error)
  } finally {
    pedidosLoading.value = false
  }
}

const load = async () => {
  loading.value = true
  loadError.value = ''
  try {
    url.value = await obtenerEnlace()
  } catch (error) {
    loadError.value = catalogoErrorMessage(error)
  } finally {
    loading.value = false
  }
}

const copy = async () => {
  try {
    await navigator.clipboard.writeText(url.value)
    copied.value = true
    clearTimeout(copyTimer)
    copyTimer = setTimeout(() => { copied.value = false }, 2000)
  } catch (error) {
    console.error('No se pudo copiar el enlace', error)
    actionError.value = 'No pudimos copiar el enlace. Selecciónalo y cópialo manualmente.'
  }
}

const copyCampana = async (campana: CampanaIncluida) => {
  try {
    await navigator.clipboard.writeText(enlaceCampana(campana.id))
    copiedCampanaId.value = campana.id
    clearTimeout(campanaCopyTimer)
    campanaCopyTimer = setTimeout(() => { copiedCampanaId.value = null }, 2000)
  } catch (error) {
    console.error('No se pudo copiar el enlace de campaña', error)
    actionError.value = 'No pudimos copiar el enlace de la campaña. Inténtalo de nuevo.'
  }
}

const buildQr = async () => {
  const request = ++qrRequest
  qrError.value = ''
  qrDataUrl.value = ''
  try {
    const QRCode = await import('qrcode')
    const result = await QRCode.toDataURL(url.value, { width: 440, margin: 2 })
    if (request === qrRequest) qrDataUrl.value = result
  } catch (error) {
    console.error('No se pudo generar el QR', error)
    if (request === qrRequest) qrError.value = 'No pudimos generar el código QR.'
  }
}

const openCampanaQr = async (campana: CampanaIncluida) => {
  const request = ++campanaQrRequest
  campanaQr.value = campana
  campanaQrData.value = ''
  campanaQrError.value = ''
  try {
    const QRCode = await import('qrcode')
    const result = await QRCode.toDataURL(enlaceCampana(campana.id), { width: 440, margin: 2 })
    if (request === campanaQrRequest) campanaQrData.value = result
  } catch (error) {
    console.error('No se pudo generar el QR de la campaña', error)
    if (request === campanaQrRequest) campanaQrError.value = 'No pudimos generar el QR de la campaña.'
  }
}
const closeCampanaQr = () => { campanaQrRequest++; campanaQr.value = null }

watch(url, (value, previous) => {
  if (value && value !== previous) {
    copied.value = false
    copiedCampanaId.value = null
    closeCampanaQr()
    campanas.value = []
    void loadCampanas()
    void buildQr()
  }
}, { flush: 'sync' })

const regenerate = async () => {
  if (regenerating.value) return
  regenerating.value = true
  actionError.value = ''
  try {
    url.value = await regenerarEnlace()
    confirmOpen.value = false
    successMsg.value = 'Generamos un nuevo enlace. El anterior dejó de funcionar.'
  } catch (error) {
    actionError.value = catalogoErrorMessage(error)
    confirmOpen.value = false
  } finally {
    regenerating.value = false
  }
}

onMounted(() => {
  if (!isActiveDistributor.value) {
    loading.value = false
    pedidosLoading.value = false
    return
  }
  void load()
  void fetchMiDeuda()
  void loadPedidos()
})
onBeforeUnmount(() => {
  clearTimeout(copyTimer)
  clearTimeout(campanaCopyTimer)
  catalogoRequest++
  qrRequest++
  campanaQrRequest++
})
</script>

<template>
  <AppShell :show-search="false">
    <template #breadcrumb><span class="breadcrumb">Inicio · <strong>Mi catálogo</strong></span></template>
    <div v-if="!isActiveDistributor" class="page-body"><DistributorOnlyNotice /></div>
    <div v-else class="page-body">
      <header class="page-header">
        <div><h1 class="page-title">Mi catálogo compartible</h1><p class="page-subtitle">Comparte tu catálogo y acompaña los pedidos de tus compradores.</p></div>
      </header>

      <div v-if="successMsg" class="alert alert-success" role="status">{{ successMsg }}<button type="button" aria-label="Cerrar mensaje" @click="successMsg = ''">✕</button></div>
      <div v-if="actionError" class="alert alert-error" role="alert">{{ actionError }}<button type="button" aria-label="Cerrar error" @click="actionError = ''">✕</button></div>

      <section class="kpi-grid" aria-label="Resumen del catálogo">
        <article class="kpi-card kpi-orange"><div><span class="kpi-label">Pedidos por entregar</span><span v-if="pedidosLoading" class="skeleton sk-value" aria-label="Cargando" /><strong v-else class="kpi-value">{{ pedidosError || porEntregar === null ? '—' : porEntregar }}</strong><small>Solicitados y confirmados</small></div><span class="kpi-icon"><ClipboardList :size="24" aria-hidden="true" /></span></article>
        <article class="kpi-card kpi-orange"><div><span class="kpi-label">Total reservado</span><span v-if="isLoadingDeuda" class="skeleton sk-value" aria-label="Cargando" /><strong v-else class="kpi-value">{{ deuda ? formatCurrency(deuda.reservado, 'USD') : '—' }}</strong><small>Crédito reservado</small></div><span class="kpi-icon"><Package :size="24" aria-hidden="true" /></span></article>
        <article class="kpi-card kpi-blue"><div><span class="kpi-label">Crédito disponible</span><span v-if="isLoadingDeuda" class="skeleton sk-value" aria-label="Cargando" /><strong v-else class="kpi-value">{{ deuda ? formatCurrency(deuda.disponible, 'USD') : '—' }}</strong><small>Para tus pedidos</small></div><span class="kpi-icon"><Wallet :size="24" aria-hidden="true" /></span></article>
        <article class="kpi-card kpi-green"><div><span class="kpi-label">Campañas activas</span><span v-if="loading || campanasLoading" class="skeleton sk-value" aria-label="Cargando" /><strong v-else class="kpi-value">—</strong><small>Total no disponible</small></div><span class="kpi-icon"><CalendarDays :size="24" aria-hidden="true" /></span></article>
      </section>

      <div class="columns">
        <div class="column">
          <section class="card link-card" aria-labelledby="enlace-title">
            <div class="section-head"><div><span class="eyebrow">COMPARTE Y VENDE</span><h2 id="enlace-title">Tu enlace público</h2><p>Compártelo para que tus compradores puedan hacer pedidos.</p></div><span class="heading-icon"><Link2 :size="20" aria-hidden="true" /></span></div>
            <div v-if="loading" class="skeleton-group" aria-busy="true" aria-label="Cargando enlace"><span class="skeleton sk-line" /><span class="skeleton sk-line short" /><span class="skeleton sk-qr" /></div>
            <ApiErrorState v-else-if="loadError" :message="loadError" @retry="load" />
            <template v-else>
              <label class="sr-only" for="catalogo-url">Enlace público de tu catálogo</label>
              <div class="url-row"><input id="catalogo-url" class="url-input" type="text" readonly :value="url" @focus="($event.target as HTMLInputElement).select()" /><button type="button" class="btn btn-primary" @click="copy">{{ copied ? '¡Copiado!' : 'Copiar' }}</button></div>
              <div class="share-actions">
                <a class="btn btn-whatsapp" :href="whatsappHref" target="_blank" rel="noopener noreferrer">Compartir por WhatsApp</a>
                <a class="btn" :href="url" target="_blank" rel="noopener noreferrer">Ver vista previa</a>
                <button type="button" class="btn" :aria-expanded="showQr" @click="showQr = !showQr">{{ showQr ? 'Ocultar QR' : 'Mostrar código QR' }}</button>
              </div>
              <div v-if="showQr" class="qr-box">
                <img v-if="qrDataUrl" :src="qrDataUrl" alt="Código QR de tu catálogo" width="160" height="160" />
                <ApiErrorState v-else-if="qrError" :message="qrError" @retry="buildQr" />
                <span v-else class="skeleton sk-qr" aria-label="Generando QR" />
                <div><strong>Tu catálogo, a un escaneo</strong><p>Descarga el QR para compartirlo.</p><a v-if="qrDataUrl" class="btn btn-small" :href="qrDataUrl" download="qr-mi-catalogo.png">Descargar PNG</a></div>
              </div>
              <button type="button" class="link-button regenerate" @click="confirmOpen = true">Regenerar enlace</button>
            </template>
          </section>

          <section class="card" aria-labelledby="campanas-title">
            <div class="section-head"><div><span class="eyebrow">TU OFERTA</span><h2 id="campanas-title">Campañas incluidas</h2><p>Campañas activas y su disponibilidad en tu catálogo público.</p></div></div>
            <div v-if="loading || campanasLoading" class="skeleton-group" aria-busy="true" aria-label="Cargando campañas"><span v-for="n in 3" :key="n" class="skeleton sk-line" /></div>
            <ApiErrorState v-else-if="loadError" :message="loadError" @retry="load" />
            <ApiErrorState v-else-if="campanasError" :message="campanasError" @retry="loadCampanas" />
            <p v-else-if="campanas.length === 0" class="empty">Aún no hay campañas activas.</p>
            <ul v-else class="campaign-list">
              <li v-for="campana in campanas" :key="campana.id" class="campaign-card" :class="{ 'campaign-unavailable': !campana.visible }">
                <div class="campaign-top"><div><h3>{{ campana.nombre }}</h3><span class="muted">{{ vigencia(campana) }}</span></div><span class="badge" :class="campana.visible ? 'badge-green' : 'badge-muted'">{{ campana.visible ? 'Visible' : 'No visible' }}</span></div>
                <p v-if="!campana.visible" class="campaign-reason">{{ campana.motivoNoVisible }}</p>
                <template v-else>
                  <p class="kit-count">{{ campana.kits.length }} {{ campana.kits.length === 1 ? 'kit' : 'kits' }}</p>
                  <ul class="kit-list"><li v-for="kit in campana.kits" :key="kit.kit_id"><span>{{ kit.nombre }}</span><strong>{{ kit.stock_disponible }} disponibles</strong></li></ul>
                  <div class="row-actions"><button type="button" class="btn btn-small" :aria-label="`Copiar enlace de ${campana.nombre}`" @click="copyCampana(campana)">{{ copiedCampanaId === campana.id ? '¡Copiado!' : 'Copiar enlace de esta campaña' }}</button><button type="button" class="btn btn-small" :aria-label="`Ver QR de ${campana.nombre}`" @click="openCampanaQr(campana)"><QrCode :size="15" aria-hidden="true" /> QR</button></div>
                </template>
              </li>
            </ul>
          </section>

          <section class="card" aria-labelledby="credit-title">
            <div class="section-head"><div><span class="eyebrow">RESUMEN FINANCIERO</span><h2 id="credit-title">Mi crédito</h2><p>Resumen de tu límite de crédito para pedidos.</p></div><span v-if="deuda" class="badge badge-blue">{{ Math.round(creditProgress) }}% usado</span></div>
            <div v-if="isLoadingDeuda" class="skeleton-group" aria-busy="true" aria-label="Cargando crédito"><span class="skeleton sk-line" /><span class="skeleton sk-line short" /></div>
            <ApiErrorState v-else-if="deudaError" :message="deudaError" @retry="fetchMiDeuda" />
            <template v-else-if="deuda">
              <div class="credit-amounts"><div><span>Límite</span><strong>{{ formatCurrency(deuda.limite, 'USD') }}</strong></div><div><span>Usado</span><strong>{{ formatCurrency(creditoUsado, 'USD') }}</strong></div><div><span>Disponible</span><strong>{{ formatCurrency(deuda.disponible, 'USD') }}</strong></div></div>
              <div class="credit-progress" role="progressbar" :aria-valuenow="Math.round(creditProgress)" aria-valuemin="0" aria-valuemax="100" :aria-label="`Crédito utilizado: ${Math.round(creditProgress)}%`"><span :class="{ high: creditProgress > 80 }" :style="{ width: `${creditProgress}%` }" /></div>
              <p v-if="creditProgress > 80" class="credit-warning">Has utilizado más del 80% de tu crédito.</p>
            </template>
          </section>
        </div>

        <section class="card orders" aria-labelledby="pedidos-title">
          <div class="section-head"><div><span class="eyebrow">TUS COMPRADORES</span><h2 id="pedidos-title">Pedidos de compradores</h2><p>Los 10 pedidos más recientes.</p></div><RouterLink class="link-button" :to="{ name: 'pedidos-catalogo' }">Ver todos</RouterLink></div>
          <div v-if="pedidosLoading" class="skeleton-group" aria-busy="true" aria-label="Cargando pedidos"><span v-for="n in 4" :key="n" class="skeleton sk-order" /></div>
          <ApiErrorState v-else-if="pedidosError" :message="pedidosError" @retry="loadPedidos" />
          <p v-else-if="pedidos.length === 0" class="empty">Aún no tienes pedidos. Comparte tu catálogo para recibir el primero.</p>
          <ul v-else class="order-list">
            <li v-for="pedido in pedidos" :key="pedido.id" class="order-card">
              <div class="order-head"><strong>{{ pedido.codigo }}</strong><span class="badge" :class="pedido.estado === 'cancelado' ? 'badge-red' : pedido.estado === 'entregado' ? 'badge-green' : 'badge-blue'">{{ pedido.estado === 'cancelado' ? 'Cancelado' : pedido.estado === 'entregado' ? 'Entregado' : pedido.estado === 'confirmado' ? 'Confirmado' : 'Solicitado' }}</span></div>
              <p class="buyer">{{ nombreComprador(pedido) }}</p>
              <div class="order-meta"><span>{{ formatDateTime(pedido.creado_en) }}</span><strong>{{ formatCurrency(pedido.total_referencial, 'USD') }}</strong></div>
              <ol v-if="pasoActual(pedido) >= 0" class="stepper" :aria-label="`Progreso del pedido ${pedido.codigo}`">
                <li v-for="(paso, index) in pasos" :key="paso.estado" :class="{ done: index < pasoActual(pedido), current: index === pasoActual(pedido) }" :aria-current="index === pasoActual(pedido) ? 'step' : undefined"><span class="step-dot"><Check v-if="index < pasoActual(pedido)" :size="12" aria-hidden="true" /><template v-else>{{ index + 1 }}</template></span><span>{{ paso.label }}</span></li>
              </ol>
              <a v-if="whatsappPedido(pedido)" class="order-whatsapp" :href="whatsappPedido(pedido)" target="_blank" rel="noopener noreferrer" :aria-label="`Contactar a ${nombreComprador(pedido)} por WhatsApp sobre ${pedido.codigo}`">Contactar por WhatsApp ↗</a>
            </li>
          </ul>
        </section>
      </div>
    </div>

    <AppModal :open="confirmOpen" title="¿Regenerar tu enlace?" size="sm" @close="!regenerating && (confirmOpen = false)">
      <p class="modal-text">El enlace anterior dejará de funcionar. Los compradores que lo tengan ya no podrán entrar.</p>
      <template #footer><button type="button" class="btn" :disabled="regenerating" @click="confirmOpen = false">Cancelar</button><button type="button" class="btn btn-danger" :disabled="regenerating" @click="regenerate">{{ regenerating ? 'Regenerando…' : 'Sí, regenerar' }}</button></template>
    </AppModal>
    <AppModal :open="!!campanaQr" :title="`QR de ${campanaQr?.nombre ?? 'campaña'}`" size="sm" @close="closeCampanaQr">
      <div class="campaign-qr"><img v-if="campanaQrData" :src="campanaQrData" :alt="`Código QR de ${campanaQr?.nombre}`" width="220" height="220" /><ApiErrorState v-else-if="campanaQrError" :message="campanaQrError" @retry="campanaQr && openCampanaQr(campanaQr)" /><span v-else class="skeleton sk-qr" aria-label="Generando QR" /><a v-if="campanaQrData" class="btn btn-primary" :href="campanaQrData" :download="`qr-campana-${campanaQr?.id}.png`">Descargar PNG</a></div>
      <template #footer><button type="button" class="btn" @click="closeCampanaQr">Cerrar</button></template>
    </AppModal>
  </AppShell>
</template>

<style scoped>
.page-body { padding:24px 24px 168px; display:flex; flex-direction:column; gap:16px; width:100%; box-sizing:border-box; }
.page-header { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:16px; }
.page-title { font-size:22px; font-weight:700; color:#1a1a1a; margin:0 0 2px; } .page-subtitle { font-size:12px; color:#64748b; margin:0; } .breadcrumb { color:#64748b; font-size:12px; }
.kpi-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:16px; } .kpi-card { position:relative; overflow:hidden; min-width:0; min-height:104px; box-sizing:border-box; display:flex; justify-content:space-between; align-items:center; padding:20px; border:1px solid #e2e8f0; border-radius:16px; background:#fff; box-shadow:0 2px 8px rgba(15,23,42,.06); } .kpi-card::before { content:''; position:absolute; inset:0 0 auto; height:3px; background:var(--accent); } .kpi-blue { --accent:#2563eb; --bg:#eff6ff; } .kpi-orange { --accent:#a85b08; --bg:#fff7ed; } .kpi-green { --accent:#15803d; --bg:#f0fdf4; } .kpi-label { display:block; margin-bottom:8px; color:#526579; font-size:11px; } .kpi-value { display:block; color:#142337; font-size:26px; line-height:1.15; overflow-wrap:anywhere; } .kpi-card small { display:block; margin-top:5px; color:#64748b; font-size:11px; } .kpi-icon,.heading-icon { display:grid; place-items:center; flex:none; width:46px; height:46px; margin-left:12px; border-radius:50%; color:var(--accent,#2563eb); background:var(--bg,#eff6ff); }
.columns { display:grid; grid-template-columns:minmax(0,1.05fr) minmax(0,.95fr); align-items:start; gap:16px; } .column { display:flex; flex-direction:column; gap:16px; min-width:0; } .card { min-width:0; display:flex; flex-direction:column; gap:16px; padding:24px; border:1px solid #e2e8f0; border-radius:16px; background:#fff; box-shadow:0 2px 8px rgba(15,23,42,.05); } .section-head { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; } .section-head h2 { margin:2px 0 4px; color:#172b40; font-size:17px; } .section-head p,.qr-box p { margin:0; color:#64748b; font-size:12px; line-height:1.5; } .eyebrow { color:#1d6ab5; font-size:10px; font-weight:700; letter-spacing:.08em; }
.url-row { display:flex; gap:8px; } .url-input { min-width:0; flex:1; box-sizing:border-box; padding:11px 12px; border:1px solid #dbe5f1; border-radius:10px; background:#f8fafc; color:#164e78; font:inherit; font-size:14px; } .share-actions,.row-actions { display:flex; flex-wrap:wrap; gap:8px; } .btn { display:inline-flex; justify-content:center; align-items:center; gap:6px; min-height:40px; box-sizing:border-box; padding:8px 14px; border:1px solid #dbe3ef; border-radius:9px; background:#fff; color:#243b53; font:inherit; font-size:13px; font-weight:600; text-align:center; text-decoration:none; cursor:pointer; } .btn:disabled { opacity:.6; cursor:not-allowed; } .btn-primary { border-color:#1768b8; color:#fff; background:linear-gradient(135deg,#4ab8f5,#1a6ab5); } .btn-whatsapp { border-color:#168445; color:#fff; background:#168445; } .btn-danger { color:#b91c1c; border-color:#fecaca; background:#fef2f2; } .btn-small { min-height:34px; padding:6px 10px; font-size:12px; } .link-button { border:0; background:none; padding:0; color:#1768b8; font:inherit; font-size:12px; font-weight:700; cursor:pointer; text-decoration:none; } .regenerate { align-self:flex-start; color:#64748b; text-decoration:underline; }
.qr-box { display:flex; align-items:center; gap:16px; padding:14px; border:1px solid #dbeafe; border-radius:12px; background:#f5faff; } .qr-box img { width:130px; height:130px; flex:none; background:#fff; border-radius:8px; } .qr-box strong { color:#172b40; font-size:13px; } .qr-box p { margin:4px 0 10px; } .campaign-qr { display:flex; flex-direction:column; gap:12px; align-items:center; } .campaign-qr img { max-width:100%; height:auto; }
.campaign-list,.order-list,.kit-list { list-style:none; margin:0; padding:0; } .campaign-list,.order-list { display:flex; flex-direction:column; gap:12px; } .campaign-card,.order-card { padding:16px; border:1px solid #e2e8f0; border-radius:16px; background:#fbfdff; } .campaign-top,.order-head,.order-meta { display:flex; justify-content:space-between; align-items:flex-start; gap:10px; } .campaign-top h3 { margin:0 0 4px; color:#172b40; font-size:15px; overflow-wrap:anywhere; } .muted { color:#64748b; font-size:12px; line-height:1.5; } .data-note { margin:0; } .badge { flex:none; display:inline-block; padding:4px 9px; border-radius:999px; font-size:11px; font-weight:700; } .badge-green { background:#dcfce7; color:#166534; } .badge-blue { background:#dbeafe; color:#1d4ed8; } .badge-red { background:#fee2e2; color:#b91c1c; } .kit-count { margin:12px 0 6px; color:#526579; font-size:12px; font-weight:700; } .kit-list li { display:flex; justify-content:space-between; gap:8px; padding:6px 0; color:#526579; font-size:12px; } .kit-list strong { flex:none; color:#166534; } .row-actions { margin-top:12px; }
.campaign-unavailable { background:#f8fafc; border-color:#e2e8f0; } .campaign-unavailable h3 { color:#64748b; } .badge-muted { background:#e2e8f0; color:#475569; } .campaign-reason { margin:12px 0 0; color:#526579; font-size:12px; }
.orders { min-height:200px; } .order-head strong { color:#1d4ed8; font-size:14px; } .buyer { margin:9px 0 4px; color:#172b40; font-size:14px; font-weight:700; overflow-wrap:anywhere; } .order-meta { color:#64748b; font-size:12px; } .order-meta strong { color:#172b40; font-size:14px; } .stepper { display:flex; list-style:none; margin:16px 0; padding:0; } .stepper li { position:relative; display:flex; flex:1; flex-direction:column; align-items:center; gap:5px; min-width:0; color:#64748b; font-size:10px; text-align:center; } .stepper li:not(:last-child)::after { content:''; position:absolute; top:10px; left:calc(50% + 11px); width:calc(100% - 22px); height:2px; background:#dbe3ef; } .stepper li.done:not(:last-child)::after { background:#3b82f6; } .step-dot { display:grid; place-items:center; width:22px; height:22px; border-radius:50%; background:#e2e8f0; color:#64748b; font-weight:700; } .stepper .done .step-dot,.stepper .current .step-dot { background:#2563eb; color:#fff; } .stepper .current { color:#1d4ed8; font-weight:700; } .order-whatsapp { color:#168445; font-size:12px; font-weight:700; text-decoration:none; }
.credit-amounts { display:grid; grid-template-columns:repeat(3,minmax(0,1fr)); gap:10px; } .credit-amounts div { display:flex; flex-direction:column; gap:4px; min-width:0; } .credit-amounts span { color:#64748b; font-size:12px; } .credit-amounts strong { color:#172b40; font-size:16px; overflow-wrap:anywhere; } .credit-progress { height:10px; overflow:hidden; border-radius:999px; background:#e2e8f0; } .credit-progress span { display:block; height:100%; border-radius:inherit; background:#2563eb; } .credit-progress .high { background:#dc2626; } .credit-warning { margin:0; color:#b91c1c; font-size:12px; }
.empty { margin:0; padding:24px 16px; border:1px dashed #cbd5e1; border-radius:12px; color:#64748b; font-size:13px; text-align:center; line-height:1.5; } .alert { display:flex; justify-content:space-between; gap:10px; padding:12px 16px; border-radius:10px; font-size:13px; } .alert button { border:0; background:none; color:inherit; cursor:pointer; } .alert-error { background:#fef2f2; border:1px solid #fecaca; color:#b91c1c; } .alert-success { background:#f0fdf4; border:1px solid #bbf7d0; color:#166534; } .modal-text { margin:0; color:#374151; font-size:14px; }
.skeleton-group { display:flex; flex-direction:column; gap:10px; } .skeleton { display:block; border-radius:8px; background:linear-gradient(90deg,#edf2f7,#e2e8f0,#edf2f7); } .sk-value { width:84px; height:27px; } .sk-line { height:42px; } .sk-line.short { width:65%; } .sk-qr { width:130px; height:130px; } .sk-order { height:130px; } .sr-only { position:absolute; width:1px; height:1px; padding:0; margin:-1px; overflow:hidden; clip:rect(0,0,0,0); white-space:nowrap; border:0; }
.page-body :is(button,a,input):focus-visible,.campaign-qr :is(button,a):focus-visible,.btn:focus-visible { outline:3px solid #1d4ed8; outline-offset:3px; }
@media(max-width:1000px) { .kpi-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
@media(max-width:768px) { .page-body { padding:16px 16px 168px; } .page-title { font-size:18px; } .columns { grid-template-columns:1fr; } .card { padding:16px; } }
@media(max-width:480px) { .kpi-grid { grid-template-columns:1fr; } .url-row { flex-direction:column; } .qr-box { align-items:flex-start; flex-direction:column; } .credit-amounts { grid-template-columns:1fr 1fr; } .page-header { flex-direction:column; align-items:flex-start; } }
</style>
