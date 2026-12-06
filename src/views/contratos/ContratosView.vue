<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, shallowRef, watch } from 'vue'
import { CheckCircle2, Clock3, FileCheck2, FileText, RotateCcw, Search, ShieldCheck, X, XCircle } from 'lucide-vue-next'
import apiClient from '@/app/apiClient'
import AppShell from '@/components/layout/AppShell.vue'
import ApiErrorState from '@/components/shared/ApiErrorState.vue'
import DatePicker from '@/components/shared/DatePicker.vue'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'
import { getApiErrorMessage } from '@/utils/apiErrorMessage'
import { formatDateTime } from '@/utils/formatters'

interface ContractItem {
  id: number
  numero_contrato: string
  estado: string
  version_contrato: number
  huella_pdf: string | null
  huella_firma_combinada: string | null
  firmado_at: string | null
  ip_firma: string | null
  gps_latitud_firma: string | number | null
  gps_longitud_firma: string | number | null
  created_at: string | null
  pdf_url?: string | null
  distribuidor: { membresia_id: number | null; nombre: string; email: string | null; documento: string | null }
  kit: { id: number | null; nombre: string | null; precio_unitario: number; cantidad: number | null }
  campana: { id: number | null; nombre: string | null }
  dispositivo_firma?: { nombre_dispositivo: string | null; plataforma: string | null; fingerprint: string | null } | null
}

interface Pagination<T> {
  data: T[]
  current_page: number
  last_page: number
  per_page: number
  total: number
}

interface SuccessResponse<T> { status: string; data: T }
interface ListFilters { search?: string; estado: string }

const { authHeaders } = useAuthenticatedSession()
const isLoading = ref(false)
const isDetailLoading = ref(false)
const isTemplateLoading = ref(false)
const contractsError = ref('')
const detailError = ref('')
const templateError = ref('')
const copyMessage = ref('')
const contracts = shallowRef<ContractItem[]>([])
const selectedContract = shallowRef<ContractItem | null>(null)
const selectedContractId = ref<number | null>(null)
const templateClauses = shallowRef<string[]>([])
const filters = reactive({ search: '', estado: 'todos', desde: '', hasta: '' })
const pagination = reactive({ current_page: 1, last_page: 1, total: 0 })
const drawerOpen = ref(false)
const drawer = ref<HTMLElement | null>(null)
let returnFocus: HTMLElement | null = null
let searchTimer: ReturnType<typeof setTimeout> | undefined
let listRequestId = 0
let detailRequestId = 0
let templateRequestId = 0

const statusOptions = [
  { value: 'todos', label: 'Todos' },
  { value: 'generado', label: 'Generado' },
  { value: 'presentado', label: 'Presentado' },
  { value: 'firmado', label: 'Firmado' },
  { value: 'rechazado_por_usuario', label: 'Rechazado' },
  { value: 'anulado', label: 'Anulado' },
] as const

const rangeInvalid = computed(() => Boolean(filters.desde && filters.hasta && filters.desde > filters.hasta))
const errorMessage = (error: unknown) =>
  getApiErrorMessage(error, { forbiddenMessage: 'No tienes permiso para ver los contratos' })
const usd = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' })
const formatMoney = (value: number | null) => value === null ? '—' : usd.format(value)
const stateLabel = (state: string) => statusOptions.find((option) => option.value === state)?.label ?? state
const stateClass = (state: string) => ({
  'badge--green': state === 'firmado',
  'badge--amber': state === 'presentado',
  'badge--red': state === 'rechazado_por_usuario' || state === 'anulado',
  'badge--neutral': !['firmado', 'presentado', 'rechazado_por_usuario', 'anulado'].includes(state),
})
const abbreviation = (value: string) => value.length > 24 ? `${value.slice(0, 12)}…${value.slice(-8)}` : value

const contractMetrics = computed(() => [
  { label: 'Total', value: contracts.value.length, icon: FileText, tone: 'blue' },
  { label: 'Firmados', value: contracts.value.filter((item) => item.estado === 'firmado').length, icon: CheckCircle2, tone: 'green' },
  { label: 'Pendientes', value: contracts.value.filter((item) => ['generado', 'presentado'].includes(item.estado)).length, icon: Clock3, tone: 'amber' },
  { label: 'Observados', value: contracts.value.filter((item) => ['rechazado_por_usuario', 'anulado'].includes(item.estado)).length, icon: XCircle, tone: 'red' },
  { label: 'PDF con huella', value: contracts.value.filter((item) => Boolean(item.huella_pdf)).length, icon: ShieldCheck, tone: 'violet' },
])

const selectedGps = computed(() => {
  const lat = selectedContract.value?.gps_latitud_firma
  const lng = selectedContract.value?.gps_longitud_firma
  if (lat == null || lng == null || String(lat).trim() === '' || String(lng).trim() === '') return null
  const latitude = Number(lat)
  const longitude = Number(lng)
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude) || Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return null
  return { text: `${lat}, ${lng}`, url: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${latitude},${longitude}`)}` }
})

const requestPage = async (page: number, params: ListFilters) => {
  const response = await apiClient.get<SuccessResponse<Pagination<ContractItem>>>('/workspace/admin/contratos', {
    headers: authHeaders(),
    params: { page, ...params },
  })
  return response.data.data
}

const localDate = (value: string | null) => {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

const loadContracts = async (page = 1) => {
  const requestId = ++listRequestId
  if (rangeInvalid.value) {
    isLoading.value = false
    contracts.value = []
    contractsError.value = ''
    return
  }
  isLoading.value = true
  contractsError.value = ''
  const params = { search: filters.search.trim() || undefined, estado: filters.estado }
  const desde = filters.desde
  const hasta = filters.hasta
  try {
    if (desde || hasta) {
      const first = await requestPage(1, params)
      const all = [...first.data]
      for (let next = 2; next <= first.last_page; next++) {
        if (requestId !== listRequestId) return
        const result = await requestPage(next, params)
        all.push(...result.data)
      }
      if (requestId !== listRequestId) return
      const filtered = all.filter((item) => {
        const date = localDate(item.created_at)
        return date !== null && (!desde || date >= desde) && (!hasta || date <= hasta)
      })
      const perPage = first.per_page
      if (!Number.isInteger(perPage) || perPage < 1) throw new Error('Paginación de contratos inválida.')
      const lastPage = Math.max(1, Math.ceil(filtered.length / perPage))
      const currentPage = Math.min(page, lastPage)
      contracts.value = filtered.slice((currentPage - 1) * perPage, currentPage * perPage)
      Object.assign(pagination, { current_page: currentPage, last_page: lastPage, total: filtered.length })
    } else {
      const result = await requestPage(page, params)
      if (requestId !== listRequestId) return
      contracts.value = result.data
      Object.assign(pagination, { current_page: result.current_page, last_page: result.last_page, total: result.total })
    }
  } catch (error) {
    if (requestId !== listRequestId) return
    contracts.value = []
    Object.assign(pagination, { current_page: 1, last_page: 1, total: 0 })
    contractsError.value = errorMessage(error)
  } finally {
    if (requestId === listRequestId) isLoading.value = false
  }
}

const loadTemplate = async () => {
  const requestId = ++templateRequestId
  isTemplateLoading.value = true
  templateError.value = ''
  try {
    const response = await apiClient.get<SuccessResponse<{ clausulas: string[] }>>('/workspace/admin/contratos/plantilla', {
      headers: authHeaders(),
    })
    if (requestId !== templateRequestId) return
    templateClauses.value = response.data.data.clausulas ?? []
  } catch (error) {
    if (requestId !== templateRequestId) return
    templateClauses.value = []
    templateError.value = errorMessage(error)
  } finally {
    if (requestId === templateRequestId) isTemplateLoading.value = false
  }
}

const selectContract = async (id: number) => {
  if (!drawerOpen.value) returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
  drawerOpen.value = true
  selectedContractId.value = id
  selectedContract.value = null
  detailError.value = ''
  copyMessage.value = ''
  const requestId = ++detailRequestId
  isDetailLoading.value = true
  await nextTick()
  drawer.value?.focus()
  try {
    const response = await apiClient.get<SuccessResponse<ContractItem>>(`/workspace/admin/contratos/${id}`, {
      headers: authHeaders(),
    })
    if (requestId === detailRequestId) selectedContract.value = response.data.data
  } catch (error) {
    if (requestId === detailRequestId) detailError.value = errorMessage(error)
  } finally {
    if (requestId === detailRequestId) isDetailLoading.value = false
  }
}

const closeDrawer = () => {
  drawerOpen.value = false
  detailRequestId++
  isDetailLoading.value = false
  selectedContract.value = null
  selectedContractId.value = null
  nextTick(() => returnFocus?.focus())
}

const drawerKeydown = (event: KeyboardEvent) => {
  if (event.key === 'Escape') {
    event.preventDefault()
    closeDrawer()
  } else if (event.key === 'Tab' && drawer.value) {
    const elements = Array.from(drawer.value.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])'))
    const first = elements[0]
    const last = elements[elements.length - 1]
    if (!first || !last) {
      event.preventDefault()
      drawer.value.focus()
    } else if (event.shiftKey && (document.activeElement === first || document.activeElement === drawer.value)) {
      event.preventDefault()
      last.focus()
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault()
      first.focus()
    }
  }
}

const copyHash = async (value: string) => {
  try {
    await navigator.clipboard.writeText(value)
    copyMessage.value = 'Huella copiada.'
  } catch (error) {
    console.error('No se pudo copiar la huella del PDF.', error)
    copyMessage.value = 'No se pudo copiar la huella. El valor completo se muestra a continuación.'
  }
}

watch(() => filters.search, () => {
  clearTimeout(searchTimer)
  listRequestId++
  isLoading.value = true
  searchTimer = setTimeout(() => { void loadContracts(1) }, 300)
})
watch(() => [filters.estado, filters.desde, filters.hasta], () => {
  clearTimeout(searchTimer)
  void loadContracts(1)
})
onMounted(() => { void loadContracts(); void loadTemplate() })
onBeforeUnmount(() => {
  clearTimeout(searchTimer)
  listRequestId++
  detailRequestId++
  templateRequestId++
})
</script>

<template>
  <AppShell>
    <template #breadcrumb><span class="breadcrumb">Inicio · <strong>Contratos</strong></span></template>
    <div class="page-body contracts-page">
      <header class="page-header">
        <div>
          <h1 class="page-title">Contratos digitales</h1>
          <p class="page-subtitle">Contratos de solicitudes de kits, con su estado de firma y evidencia de integridad</p>
        </div>
        <button class="btn-outline" type="button" :disabled="isLoading || rangeInvalid" @click="loadContracts(pagination.current_page)">
          <RotateCcw :size="14" aria-hidden="true" /> Actualizar
        </button>
      </header>

      <section aria-label="Resumen de contratos">
        <p class="summary-caption">Resumen de la página visible</p>
        <div v-if="isLoading" class="summary-grid" aria-busy="true" aria-label="Cargando resumen">
          <div v-for="n in 5" :key="n" class="kpi-card skeleton" />
        </div>
        <div v-else-if="!contractsError && !rangeInvalid" class="summary-grid">
          <article v-for="metric in contractMetrics" :key="metric.label" class="kpi-card" :class="`kpi--${metric.tone}`">
            <div><span class="kpi-label">{{ metric.label }}</span><strong class="kpi-value">{{ metric.value }}</strong></div>
            <span class="kpi-icon"><component :is="metric.icon" :size="21" aria-hidden="true" /></span>
          </article>
        </div>
      </section>

      <section class="list-card">
        <div class="section-heading">
          <div><h2>Bandeja contractual</h2><p>Consulta de contratos y evidencia de firma.</p></div>
          <span v-if="!contractsError && !isLoading && !rangeInvalid" class="result-count">{{ pagination.total }} resultados</span>
        </div>
        <div class="filters">
          <div class="search-field">
            <label for="contract-search">Buscar</label>
            <div class="search-control"><Search :size="16" aria-hidden="true" /><input id="contract-search" v-model="filters.search" type="search" maxlength="120" placeholder="Contrato, distribuidor o documento" /></div>
          </div>
          <DatePicker id="contract-from" v-model="filters.desde" label="Desde" :range-start="filters.desde" :range-end="filters.hasta" />
          <DatePicker id="contract-to" v-model="filters.hasta" label="Hasta" :invalid="rangeInvalid" :error-message="rangeInvalid ? 'La fecha Hasta no puede ser anterior a Desde.' : ''" :range-start="filters.desde" :range-end="filters.hasta" />
        </div>
        <p class="filter-help">El rango corresponde a la fecha de creación del contrato.</p>
        <div class="status-filters" aria-label="Filtrar por estado">
          <button v-for="option in statusOptions" :key="option.value" type="button" class="filter-pill" :class="{ 'filter-pill--active': filters.estado === option.value }" :aria-pressed="filters.estado === option.value" @click="filters.estado = option.value">{{ option.label }}</button>
        </div>

        <div v-if="isLoading" class="loading-list" aria-busy="true" aria-label="Cargando contratos"><span v-for="n in 5" :key="n" class="skeleton" /></div>
        <ApiErrorState v-else-if="contractsError" :message="contractsError" @retry="loadContracts(pagination.current_page)" />
        <div v-else-if="rangeInvalid" class="empty-state"><FileText :size="26" aria-hidden="true" /><strong>Revisa el rango de fechas</strong></div>
        <div v-else-if="!contracts.length" class="empty-state"><FileText :size="26" aria-hidden="true" /><strong>No hay contratos para estos filtros</strong><span>Prueba otra búsqueda, estado o rango de fechas.</span></div>
        <div v-else class="table-wrap">
          <table class="data-table">
            <thead><tr><th>Contrato</th><th>Campaña y kit</th><th>Distribuidor</th><th>Estado</th><th>Integridad</th><th>Firma</th></tr></thead>
            <tbody>
              <tr v-for="contract in contracts" :key="contract.id" @click="selectContract(contract.id)">
                <td><button class="row-link" type="button" @click.stop="selectContract(contract.id)">{{ contract.numero_contrato }}</button><span class="secondary">Versión {{ contract.version_contrato }} · {{ formatDateTime(contract.created_at) }}</span></td>
                <td><strong>{{ contract.campana.nombre || 'Sin campaña' }}</strong><span class="secondary">{{ contract.kit.nombre || 'Sin kit' }} · {{ contract.kit.cantidad ?? '—' }} kits</span></td>
                <td><strong>{{ contract.distribuidor.nombre || 'Sin distribuidor' }}</strong><span class="secondary">{{ contract.distribuidor.documento || contract.distribuidor.email || 'Sin documento' }}</span></td>
                <td><span class="badge" :class="stateClass(contract.estado)">{{ stateLabel(contract.estado) }}</span></td>
                <td><div class="integrity-stack"><span class="integrity-indicator" :class="{ 'integrity-indicator--active': contract.huella_pdf }" :title="contract.huella_pdf ? 'PDF sellado con huella' : 'PDF sin huella registrada'">PDF</span><span class="integrity-indicator" :class="{ 'integrity-indicator--active': contract.huella_firma_combinada }" :title="contract.huella_firma_combinada ? 'Firma registrada' : 'Firma sin huella registrada'">Firma</span></div></td>
                <td><span v-if="contract.estado === 'firmado'">{{ contract.firmado_at ? formatDateTime(contract.firmado_at) : 'Fecha no disponible' }}</span><span v-else class="pending">Pendiente</span></td>
              </tr>
            </tbody>
          </table>
        </div>
        <div v-if="!isLoading && !contractsError && !rangeInvalid && pagination.last_page > 1" class="pagination">
          <button class="btn-outline" type="button" :disabled="pagination.current_page <= 1" @click="loadContracts(pagination.current_page - 1)">Anterior</button>
          <span>Página {{ pagination.current_page }} de {{ pagination.last_page }}</span>
          <button class="btn-outline" type="button" :disabled="pagination.current_page >= pagination.last_page" @click="loadContracts(pagination.current_page + 1)">Siguiente</button>
        </div>
      </section>

      <section class="template-card">
        <div class="section-heading"><div><h2>Plantilla vigente</h2><p>Cláusulas de la plantilla, en modo lectura.</p></div><FileText :size="20" aria-hidden="true" /></div>
        <div v-if="isTemplateLoading" class="loading-list" aria-busy="true" aria-label="Cargando plantilla"><span v-for="n in 3" :key="n" class="skeleton" /></div>
        <ApiErrorState v-else-if="templateError" :message="templateError" @retry="loadTemplate" />
        <div v-else-if="!templateClauses.length" class="empty-state"><FileText :size="26" aria-hidden="true" /><strong>No hay cláusulas disponibles</strong><span>El servicio no ha proporcionado cláusulas para la plantilla vigente.</span></div>
        <div v-else class="clauses">
          <details v-for="(clause, index) in templateClauses" :key="index"><summary>Cláusula {{ index + 1 }}</summary><p>{{ clause }}</p></details>
        </div>
      </section>
    </div>

    <Teleport to="body">
      <div v-if="drawerOpen" class="drawer-overlay" @click.self="closeDrawer">
        <aside ref="drawer" class="drawer" role="dialog" aria-modal="true" aria-labelledby="contract-drawer-title" tabindex="-1" @keydown="drawerKeydown">
          <header class="drawer-header">
            <div><h2 id="contract-drawer-title">{{ selectedContract?.numero_contrato || 'Detalle del contrato' }}</h2><p v-if="selectedContract">Versión {{ selectedContract.version_contrato }} · {{ selectedContract.distribuidor.nombre || 'Sin distribuidor' }}</p><span v-if="selectedContract" class="badge" :class="stateClass(selectedContract.estado)">{{ stateLabel(selectedContract.estado) }}</span></div>
            <button type="button" class="close-button" aria-label="Cerrar detalle" @click="closeDrawer"><X :size="20" aria-hidden="true" /></button>
          </header>
          <div class="drawer-body">
            <div v-if="isDetailLoading" class="loading-list" aria-busy="true" aria-label="Cargando detalle"><span v-for="n in 6" :key="n" class="skeleton" /></div>
            <ApiErrorState v-else-if="detailError" :message="detailError" @retry="selectedContractId !== null && selectContract(selectedContractId)" />
            <template v-else-if="selectedContract">
              <section class="detail-section">
                <h3>Estado del contrato</h3>
                <ol class="timeline">
                  <li class="timeline--done"><strong>Generado</strong><span v-if="selectedContract.created_at">{{ formatDateTime(selectedContract.created_at) }}</span></li>
                  <li :class="{ 'timeline--done': selectedContract.estado === 'presentado' }"><strong>Presentado</strong><span v-if="selectedContract.estado !== 'presentado'">Sin información de presentación</span></li>
                  <li :class="{ 'timeline--done': selectedContract.estado === 'firmado' }"><strong>Firmado</strong><span v-if="selectedContract.estado === 'firmado' && selectedContract.firmado_at">{{ formatDateTime(selectedContract.firmado_at) }}</span></li>
                  <li v-if="['rechazado_por_usuario', 'anulado'].includes(selectedContract.estado)" class="timeline--rejected"><strong>{{ stateLabel(selectedContract.estado) }}</strong><span>Motivo no disponible</span></li>
                </ol>
              </section>
              <section class="detail-section">
                <h3>Contrato</h3>
                <dl class="details-grid">
                  <div><dt>Campaña</dt><dd>{{ selectedContract.campana.nombre || 'Sin campaña' }}</dd></div>
                  <div><dt>Kit</dt><dd>{{ selectedContract.kit.nombre || 'Sin kit' }}</dd></div>
                  <div><dt>Cantidad</dt><dd>{{ selectedContract.kit.cantidad ?? '—' }}</dd></div>
                  <div><dt>Precio unitario</dt><dd>{{ formatMoney(selectedContract.kit.precio_unitario) }}</dd></div>
                  <div><dt>Total</dt><dd>{{ formatMoney(selectedContract.kit.cantidad == null ? null : selectedContract.kit.precio_unitario * selectedContract.kit.cantidad) }}</dd></div>
                </dl>
              </section>
              <section class="detail-section">
                <h3>Integridad</h3>
                <dl class="details-grid">
                  <div class="detail-full"><dt>Huella del PDF</dt><dd v-if="selectedContract.huella_pdf" class="hash-line"><span :title="selectedContract.huella_pdf">{{ copyMessage.startsWith('No se pudo') ? selectedContract.huella_pdf : abbreviation(selectedContract.huella_pdf) }}</span><button type="button" class="copy-button" @click="copyHash(selectedContract.huella_pdf)">Copiar</button></dd><dd v-else>No disponible</dd><span class="copy-message" role="status">{{ copyMessage }}</span></div>
                  <div><dt>PDF sellado</dt><dd>{{ selectedContract.huella_pdf ? 'Sí' : 'No' }}</dd></div>
                </dl>
              </section>
              <section class="detail-section">
                <h3>Evidencia de firma</h3>
                <p v-if="selectedContract.estado !== 'firmado'" class="unsigned-note">Aún no firmado. La firma se realiza desde la app móvil del distribuidor</p>
                <p v-else-if="!selectedContract.huella_firma_combinada && !selectedContract.firmado_at && !selectedContract.ip_firma && !selectedGps && !selectedContract.dispositivo_firma?.nombre_dispositivo && !selectedContract.dispositivo_firma?.plataforma" class="evidence-empty">No hay evidencia de firma disponible.</p>
                <dl v-else class="details-grid">
                  <div v-if="selectedContract.huella_firma_combinada" class="detail-full"><dt>Huella de la firma</dt><dd class="full-hash">{{ selectedContract.huella_firma_combinada }}</dd></div>
                  <div v-if="selectedContract.firmado_at"><dt>Fecha</dt><dd>{{ formatDateTime(selectedContract.firmado_at) }}</dd></div>
                  <div v-if="selectedContract.ip_firma"><dt>IP</dt><dd>{{ selectedContract.ip_firma }}</dd></div>
                  <div v-if="selectedGps" class="detail-full"><dt>GPS</dt><dd>{{ selectedGps.text }} · <a :href="selectedGps.url" target="_blank" rel="noopener noreferrer">Ver en el mapa</a></dd></div>
                  <div v-if="selectedContract.dispositivo_firma?.nombre_dispositivo"><dt>Dispositivo</dt><dd>{{ selectedContract.dispositivo_firma.nombre_dispositivo }}</dd></div>
                  <div v-if="selectedContract.dispositivo_firma?.plataforma"><dt>Plataforma</dt><dd>{{ selectedContract.dispositivo_firma.plataforma }}</dd></div>
                </dl>
              </section>
              <div class="drawer-actions">
                <a v-if="selectedContract.pdf_url" class="pdf-button" :class="{ 'pdf-button--secondary': selectedContract.estado !== 'firmado' }" :href="selectedContract.pdf_url" target="_blank" rel="noopener noreferrer"><FileCheck2 :size="16" aria-hidden="true" /> {{ selectedContract.estado === 'firmado' ? 'Ver PDF firmado' : 'Ver PDF generado' }}</a>
                <span v-else title="PDF no disponible" tabindex="0" aria-label="PDF no disponible"><button type="button" class="pdf-button pdf-button--secondary" disabled><FileCheck2 :size="16" aria-hidden="true" /> {{ selectedContract.estado === 'firmado' ? 'Ver PDF firmado' : 'Ver PDF generado' }}</button></span>
              </div>
            </template>
          </div>
        </aside>
      </div>
    </Teleport>
  </AppShell>
</template>

<style scoped>
.contracts-page { width:100%; padding:24px 24px 168px; display:flex; flex-direction:column; gap:16px; }
.page-header { display:flex; align-items:center; justify-content:space-between; flex-wrap:wrap; gap:16px; }
.page-title { font-size:22px; font-weight:700; color:#1a1a1a; margin:0 0 2px; }
.page-subtitle { font-size:12px; color:#64748b; margin:0; }
.breadcrumb { color:#64748b; font-size:12px; }
.btn-outline { display:inline-flex; align-items:center; justify-content:center; gap:6px; padding:8px 14px; border:1px solid #d1d5db; border-radius:8px; background:#fff; color:#475569; font-size:12px; font-weight:600; }
button:disabled { opacity:.5; cursor:not-allowed; }
.summary-caption { margin:0 0 8px; color:#64748b; font-size:12px; }
.summary-grid { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:16px; }
.kpi-card { position:relative; min-width:0; min-height:104px; overflow:hidden; display:flex; justify-content:space-between; align-items:center; gap:8px; padding:18px; border:1px solid #e2e8f0; border-radius:16px; background:#fff; box-shadow:0 2px 8px rgba(15,23,42,.06); }
.kpi-card::before { content:''; position:absolute; inset:0 0 auto; height:3px; background:var(--accent); }
.kpi--blue { --accent:#2563eb; --icon-bg:#eff6ff; }.kpi--green { --accent:#15803d; --icon-bg:#f0fdf4; }.kpi--amber { --accent:#a85b08; --icon-bg:#fff7ed; }.kpi--red { --accent:#b42318; --icon-bg:#fef2f2; }.kpi--violet { --accent:#6941c6; --icon-bg:#f4f0ff; }
.kpi-label { display:block; color:#64748b; font-size:12px; font-weight:600; }.kpi-value { display:block; margin-top:8px; color:#172b40; font-size:26px; line-height:1; }.kpi-icon { display:grid; place-items:center; flex:0 0 40px; height:40px; border-radius:12px; background:var(--icon-bg); color:var(--accent); }
.list-card,.template-card { min-width:0; padding:20px; border:1px solid #e2e8f0; border-radius:16px; background:#fff; box-shadow:0 2px 8px rgba(15,23,42,.06); }
.section-heading { display:flex; justify-content:space-between; gap:12px; align-items:flex-start; margin-bottom:16px; color:#64748b; }.section-heading h2 { margin:0; color:#172b40; font-size:16px; font-weight:700; }.section-heading p { margin:4px 0 0; font-size:12px; }.result-count { font-size:12px; white-space:nowrap; }
.filters { display:grid; grid-template-columns:minmax(220px,2fr) minmax(160px,1fr) minmax(160px,1fr); align-items:start; gap:12px; }.search-field { min-width:0; }.search-field label { display:block; margin-bottom:8px; color:#475569; font-size:13px; font-weight:700; }.search-control { display:flex; align-items:center; gap:8px; min-height:42px; padding:0 12px; border:1px solid #d9e0e8; border-radius:10px; color:#94a3b8; }.search-control input { min-width:0; width:100%; border:0; outline:0; background:transparent; color:#172033; font:inherit; font-size:13px; }
.filters :deep(.date-picker-label) { color:#475569; font-size:13px; font-weight:700; }.filter-help { margin:8px 0 12px; color:#718096; font-size:11px; }.status-filters { display:flex; flex-wrap:wrap; gap:8px; margin-bottom:18px; }.filter-pill { padding:7px 12px; border:1px solid #dbe3ef; border-radius:999px; background:#f8fafc; color:#475569; font-size:12px; font-weight:600; }.filter-pill--active { border-color:#2563eb; background:#eff6ff; color:#1d4ed8; }
.table-wrap { width:100%; overflow-x:auto; }.data-table { width:100%; min-width:850px; border-collapse:collapse; text-align:left; }.data-table th { padding:12px; border-bottom:1px solid #e5e7eb; color:#64748b; font-size:11px; text-transform:uppercase; letter-spacing:.04em; }.data-table td { padding:14px 12px; border-bottom:1px solid #f1f5f9; color:#334155; font-size:12px; vertical-align:top; }.data-table tbody tr { cursor:pointer; }.data-table tbody tr:hover { background:#f8fbff; }.row-link { padding:0; border:0; background:transparent; color:#1d4ed8; font-size:13px; font-weight:700; text-align:left; }.secondary { display:block; margin-top:4px; color:#8490a2; font-size:11px; }
.badge { display:inline-flex; border-radius:999px; padding:5px 9px; font-size:11px; font-weight:700; white-space:nowrap; }.badge--green { background:#dcfce7; color:#166534; }.badge--amber { background:#fef3c7; color:#92400e; }.badge--red { background:#fee2e2; color:#b91c1c; }.badge--neutral { background:#f1f5f9; color:#475569; }.pending { color:#b45309; font-weight:700; }.integrity-stack { display:flex; gap:6px; }.integrity-indicator { border-radius:999px; padding:5px 8px; background:#f1f5f9; color:#64748b; font-size:10px; font-weight:700; }.integrity-indicator--active { background:#ecfdf3; color:#15803d; }
.pagination { display:flex; align-items:center; justify-content:flex-end; flex-wrap:wrap; gap:12px; margin-top:16px; color:#64748b; font-size:12px; }
.empty-state { display:flex; min-height:130px; align-items:center; justify-content:center; flex-direction:column; gap:8px; padding:20px; color:#94a3b8; text-align:center; font-size:12px; }.empty-state strong { color:#475569; font-size:13px; }.loading-list { display:grid; gap:10px; }.loading-list span { height:42px; border-radius:8px; }.skeleton { background:linear-gradient(90deg,#edf0f4 25%,#f7f8fa 50%,#edf0f4 75%); background-size:200% 100%; animation:pulse 1.4s ease-in-out infinite; }
.clauses { display:grid; gap:8px; }.clauses details { border:1px solid #e2e8f0; border-radius:10px; }.clauses summary { padding:12px; color:#334155; font-size:13px; font-weight:700; cursor:pointer; }.clauses p { padding:0 12px 12px; color:#475569; font-size:13px; line-height:1.55; white-space:pre-wrap; overflow-wrap:anywhere; }
.drawer-overlay { position:fixed; inset:0; z-index:300; display:flex; justify-content:flex-end; background:rgba(15,23,42,.46); }.drawer { width:min(560px,100%); height:100%; overflow-y:auto; background:#fff; box-shadow:-12px 0 40px rgba(15,23,42,.18); }.drawer-header { position:sticky; top:0; z-index:1; display:flex; justify-content:space-between; gap:12px; padding:20px 24px; border-bottom:1px solid #e2e8f0; background:#fff; }.drawer-header h2 { margin:0; color:#172b40; font-size:18px; overflow-wrap:anywhere; }.drawer-header p { margin:5px 0 8px; color:#64748b; font-size:12px; }.close-button { align-self:flex-start; padding:5px; border:0; background:transparent; color:#64748b; }.drawer-body { display:grid; gap:16px; padding:20px 24px 32px; }.detail-section { padding:16px; border:1px solid #e2e8f0; border-radius:12px; }.detail-section h3 { margin:0 0 14px; color:#172b40; font-size:14px; }.details-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }.details-grid div { min-width:0; }.detail-full { grid-column:1 / -1; }.details-grid dt { color:#64748b; font-size:11px; font-weight:700; }.details-grid dd { margin:5px 0 0; color:#172033; font-size:13px; overflow-wrap:anywhere; }.details-grid a { color:#1d4ed8; }.hash-line { display:flex; flex-wrap:wrap; align-items:center; gap:10px; }.hash-line span { overflow-wrap:anywhere; }.copy-button { padding:5px 9px; border:1px solid #cbd5e1; border-radius:7px; background:#fff; color:#1d4ed8; font-size:11px; }.copy-message { color:#475569; font-size:11px; }.full-hash { overflow-wrap:anywhere; }
.timeline { display:grid; gap:14px; margin:0; padding:0; list-style:none; }.timeline li { position:relative; display:flex; flex-direction:column; gap:3px; padding-left:22px; color:#94a3b8; font-size:12px; }.timeline li::before { content:''; position:absolute; top:3px; left:0; width:10px; height:10px; border:2px solid #cbd5e1; border-radius:50%; }.timeline li.timeline--done { color:#334155; }.timeline li.timeline--done::before { border-color:#16a34a; background:#16a34a; }.timeline li.timeline--rejected { color:#b42318; }.timeline li.timeline--rejected::before { border-color:#b42318; background:#b42318; }.timeline span { color:#64748b; font-size:11px; }.unsigned-note { margin:0; padding:12px; border-radius:8px; background:#fffbeb; color:#92400e; font-size:12px; line-height:1.5; }.evidence-empty { color:#64748b; font-size:12px; }.drawer-actions { display:flex; }.pdf-button { display:inline-flex; align-items:center; gap:7px; padding:10px 14px; border:1px solid #1d4ed8; border-radius:8px; background:#1d4ed8; color:#fff; font-size:12px; font-weight:700; text-decoration:none; }.pdf-button--secondary { border-color:#cbd5e1; background:#fff; color:#334155; }
.contracts-page :focus-visible,.drawer :focus-visible { outline:3px solid #2563eb; outline-offset:3px; }
@keyframes pulse { 0% { background-position:100% 0; } 100% { background-position:-100% 0; } }
@media (max-width:1200px) { .summary-grid { grid-template-columns:repeat(3,minmax(0,1fr)); } }
@media (max-width:768px) { .contracts-page { padding:16px 16px 168px; }.page-title { font-size:18px; }.summary-grid { grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }.filters { grid-template-columns:repeat(2,minmax(0,1fr)); }.search-field { grid-column:1 / -1; }.list-card,.template-card { padding:16px; }.kpi-card { padding:14px; } }
@media (max-width:480px) { .page-header { align-items:flex-start; flex-direction:column; }.drawer-header { padding:16px; }.drawer-body { padding:16px; }.details-grid { grid-template-columns:1fr; }.detail-full { grid-column:auto; }.filters { grid-template-columns:minmax(0,1fr); }.search-field { grid-column:auto; }.section-heading { flex-wrap:wrap; } }
@media (prefers-reduced-motion:reduce) { .skeleton { animation:none; } }
</style>
