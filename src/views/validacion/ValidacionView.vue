<template>
  <AppShell :notification-count="contarEstado('pendiente') + pendingBankCount">
    <template #breadcrumb>
      <span class="breadcrumb">Inicio › <strong>Validación</strong></span>
    </template>

    <div class="page-body admin-list-page validacion-page">

        <div v-if="errorMsg" class="admin-alert admin-alert--error">{{ errorMsg }}<button @click="errorMsg=''" class="admin-alert__close">✕</button></div>
        <div v-if="successMsg" class="admin-alert admin-alert--success">{{ successMsg }}<button @click="successMsg=''" class="admin-alert__close">✕</button></div>

        <div class="admin-list-page__header">
          <div>
            <h1 class="admin-list-page__title">Validación de Ventas</h1>
            <p class="admin-list-page__subtitle">
              <span v-if="activeTab === 'ventas' && cargando">Cargando...</span>
              <span v-else-if="activeTab === 'ventas'">{{ ventasFiltradas.length }} ventas visibles en la cola administrativa</span>
              <span v-else-if="activeTab === 'banco'">{{ pendingBankCount }} ventas aprobadas esperan confirmacion bancaria</span>
              <span v-else>Consulta de pedidos de catálogo (solo lectura)</span>
            </p>
          </div>
        </div>

        <div class="view-switcher">
          <button
            type="button"
            class="view-switcher__tab"
            :class="{ 'view-switcher__tab--active': activeTab === 'ventas' }"
            @click="activeTab = 'ventas'"
          >
            Validacion administrativa
            <span class="view-switcher__count">{{ contarEstado('pendiente') }}</span>
          </button>
          <button
            type="button"
            class="view-switcher__tab"
            :class="{ 'view-switcher__tab--active': activeTab === 'banco' }"
            @click="activeTab = 'banco'"
          >
            Confirmacion bancaria
            <span class="view-switcher__count">{{ pendingBankCount }}</span>
          </button>
          <button
            type="button"
            class="view-switcher__tab"
            :class="{ 'view-switcher__tab--active': activeTab === 'catalogo' }"
            @click="activeTab = 'catalogo'; cargarPedidosCatalogo(1)"
          >
            Pedidos de catálogo
          </button>
        </div>

        <BankValidationPanel
          v-if="activeTab === 'banco'"
          @pending-count-change="pendingBankCount = $event"
        />

        <section v-else-if="activeTab === 'catalogo'" class="catalog-validation-panel">
          <div class="catalog-validation-toolbar">
            <DatePicker
              id="catalog-orders-date-from"
              :model-value="catalogoDesde"
              label="Desde"
              :range-start="catalogoDesde"
              :range-end="catalogoHasta"
              @update:model-value="actualizarCatalogoDesde"
            />
            <DatePicker
              id="catalog-orders-date-to"
              :model-value="catalogoHasta"
              label="Hasta"
              :min="catalogoDesde"
              :range-start="catalogoDesde"
              :range-end="catalogoHasta"
              @update:model-value="actualizarCatalogoHasta"
            />
          </div>
          <div v-if="catalogoError" class="catalog-validation-error" role="alert">
            <span>{{ catalogoError }}</span>
            <button v-if="catalogoReintentar" type="button" class="catalog-retry-button" :disabled="catalogoCargando" @click="cargarPedidosCatalogo(catalogoPagina)">
              {{ catalogoCargando ? 'Cargando...' : 'Reintentar' }}
            </button>
          </div>
          <div class="table-wrap">
            <table class="data-table catalog-validation-table">
              <thead>
                <tr>
                  <th>Pedido</th>
                  <th>Distribuidor</th>
                  <th>Entrega</th>
                  <th>Ítems</th>
                  <th>Base</th>
                  <th>Cobertura de pago</th>
                  <th>Comisiones</th>
                  <th>Revisión</th>
                </tr>
              </thead>
              <tbody :aria-busy="catalogoCargando">
                <template v-if="catalogoCargando">
                  <tr v-for="row in 4" :key="`catalog-skeleton-${row}`" class="catalog-skeleton-row">
                    <td v-for="column in 8" :key="column"><span class="catalog-skeleton" /></td>
                  </tr>
                </template>
                <template v-else>
                  <tr v-if="pedidosCatalogo.length === 0 && !catalogoError">
                    <td colspan="8" class="empty-state">
                      <div class="empty-state-content">
                        <span>No hay pedidos de catálogo para este período.</span>
                      </div>
                    </td>
                  </tr>
                  <tr v-for="pedido in pedidosCatalogo" :key="pedido.id" :class="{ 'catalog-review-row': pedido.para_revision }">
                    <td><strong>{{ pedido.codigo }}</strong></td>
                    <td>{{ pedido.distribuidor?.nombre ?? '—' }}</td>
                    <td>{{ formatCatalogDelivery(pedido.entregado_en) }}</td>
                    <td>
                      <div>{{ pedido.items.length }} ítems</div>
                      <details v-if="pedido.items.length" class="catalog-items-details">
                        <summary>Ver detalle</summary>
                        <ul>
                          <li v-for="item in pedido.items" :key="item.id">
                            {{ item.nombre ?? `Kit ${item.kit_id}` }} · {{ item.cantidad }} × {{ formatCurrency(Number(item.precio_referencial)) }}
                            ({{ formatCurrency(Number(item.importe)) }})
                          </li>
                        </ul>
                      </details>
                    </td>
                    <td>{{ formatCurrency(pedido.base) }}</td>
                    <td class="catalog-coverage-cell">
                      <div>{{ formatCurrency(pedido.capital_cubierto) }} / {{ formatCurrency(pedido.base) }}</div>
                      <div class="catalog-coverage-track" role="progressbar" :aria-valuenow="coveragePercent(pedido)" aria-valuemin="0" aria-valuemax="100">
                        <span :style="{ width: `${coveragePercent(pedido)}%` }" />
                      </div>
                    </td>
                    <td>
                      <span class="catalog-commission-badge" :class="`catalog-commission-badge--${pedido.estado_comisiones}`">
                        {{ catalogCommissionStateLabel(pedido.estado_comisiones) }}
                      </span>
                    </td>
                    <td>
                      <template v-if="pedido.para_revision">
                        <span class="catalog-review-badge">Para revisión</span>
                        <small class="catalog-review-reason">{{ catalogReviewReason(pedido.motivo_revision) }}</small>
                      </template>
                      <span v-else>—</span>
                    </td>
                  </tr>
                </template>
              </tbody>
            </table>
          </div>
          <div v-if="catalogoUltimaPagina > 1" class="admin-table-footer">
            <span class="admin-table-count">Página {{ catalogoPagina }} de {{ catalogoUltimaPagina }} — {{ catalogoTotal }} total</span>
            <div class="admin-pagination">
              <button class="admin-page-btn" :disabled="catalogoPagina === 1 || catalogoCargando" @click="cargarPedidosCatalogo(catalogoPagina - 1)">Anterior</button>
              <button class="admin-page-btn admin-page-btn--active">{{ catalogoPagina }}</button>
              <button class="admin-page-btn" :disabled="catalogoPagina === catalogoUltimaPagina || catalogoCargando" @click="cargarPedidosCatalogo(catalogoPagina + 1)">Siguiente</button>
            </div>
          </div>
        </section>

        <div v-else-if="activeTab === 'ventas'" class="content-layout">
          <!-- Panel Filtros -->
          <aside class="filters-panel">
            <h3 class="filters-title">Filtros</h3>

            <!-- Contadores por estado -->
            <div class="estado-counters">
              <div class="counter-item counter-pendiente">
                <span>Pendientes</span>
                <span class="counter-badge">{{ contarEstado('pendiente') }}</span>
              </div>
              <div class="counter-item counter-validada">
                <span>Validadas</span>
                <span class="counter-badge">{{ contarEstado('aprobada') }}</span>
              </div>
              <div class="counter-item counter-rechazada">
                <span>Rechazadas</span>
                <span class="counter-badge">{{ contarEstado('rechazada') }}</span>
              </div>
            </div>

            <div class="filter-section">
              <label class="filter-label">Estado</label>
              <p class="filter-disabled" aria-disabled="true">Mostrando ventas pendientes</p>
            </div>

            <div class="filter-section">
              <label class="filter-label">Rango de Fechas</label>
              <DatePicker
                id="validation-filter-start-date"
                v-model="fechaInicio"
                label="Fecha inicio"
                :range-start="fechaInicio"
                :range-end="fechaFin"
              />
              <DatePicker
                id="validation-filter-end-date"
                v-model="fechaFin"
                label="Fecha fin"
                :min="fechaInicio"
                :range-start="fechaInicio"
                :range-end="fechaFin"
              />
            </div>

          </aside>

          <div class="table-area">
          <div class="table-toolbar">
              <div class="admin-search-box search-wide">
                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="#999" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <input type="text" v-model="busqueda" placeholder="Buscar cliente, distribuidor o kit..." class="admin-search-input" />
              </div>
            </div>

            <div v-if="cargando" class="loading-state">
              <div class="spinner"></div>
              <span>Cargando ventas...</span>
            </div>

            <div v-else class="table-wrap">
              <table class="data-table">
                <thead>
                  <tr>
                    <th>Cliente</th>
                    <th>Fecha</th>
                    <th>Distribuidor</th>
                    <th>Patrocinador</th>
                    <th>Kit</th>
                    <th>Monto</th>
                    <th>Banco</th>
                    <th>Comprobante</th>
                    <th>Estado</th>
                    <th>Acciones</th>
                  </tr>
                </thead>
                <tbody>
                  <tr v-if="ventasFiltradas.length === 0 && !cargaFallida">
                    <td colspan="10" class="empty-state">
                      <div class="empty-state-content">
                        <svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true">
                          <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16H6.5A2.5 2.5 0 0 0 4 21.5z" />
                          <path d="M4 5.5v16M8 7h8M8 11h8" />
                        </svg>
                        <span>No hay ventas pendientes.</span>
                      </div>
                    </td>
                  </tr>
                  <tr
                    v-for="v in ventasFiltradas"
                    :key="v.id"
                    class="tr-clickable"
                    :class="{ 'tr-clickable--active': selectedVentaId === v.id }"
                    @click="seleccionarVenta(v.id)"
                  >
                    <td>
                      <div class="cliente-info">
                        <div class="cliente-name">{{ v.consumidor_nombre ?? '—' }}</div>
                        <div class="cliente-doc">{{ v.consumidor_documento ?? '' }}</div>
                      </div>
                    </td>
                    <td class="td-fecha">{{ formatFecha(v.capturado_at) }}</td>
                    <td>
                      <div class="vendedor-info">
                        <div class="vendedor-avatar">{{ inicialesDistribuidor(v) }}</div>
                        <span class="vendedor-name">{{ nombreDistribuidor(v) }}</span>
                      </div>
                    </td>
                    <td class="td-lider">{{ nombrePatrocinador(v) }}</td>
                    <td class="td-kit">{{ v.kit?.nombre ?? '—' }}</td>
                    <td class="td-monto">{{ formatCurrency(v.monto_total_venta) }}</td>
                    <td class="td-banco">{{ v.cuenta_bancaria?.banco_nombre ?? v.banco ?? 'BCP' }}</td>
                    <td class="td-center">
                      <button
                        v-if="v.comprobante_foto_url"
                        type="button"
                        class="comprobante-link comprobante-link--button"
                        @click.stop="openReceiptModal(v.comprobante_foto_url, buildReceiptLabel(v))"
                      >
                        <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>
                        {{ v.numero_comprobante ?? 'TRF-' + String(v.id).padStart(3,'0') }}
                      </button>
                      <span v-else class="text-muted">—</span>
                    </td>
                    <td>
                      <span class="badge" :class="'est-' + (v.estado ?? 'pendiente')">
                        {{ labelEstado(v.estado) }}
                      </span>
                    </td>
                    <td>
                      <div class="acciones" v-if="v.estado === 'pendiente' || !v.estado">
                        <button class="btn-aprobar" @click.stop="aprobar(v)" :disabled="procesando === v.id">
                          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><polyline points="20 6 9 17 4 12"/></svg>
                          {{ procesando === v.id ? '...' : 'Aprobar' }}
                        </button>
                        <button class="btn-rechazar" @click.stop="abrirModalRechazar(v)">
                          <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                          Rechazar
                        </button>
                      </div>
                      <span v-else class="text-muted">—</span>
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <!-- Paginación -->
            <div v-if="meta.last_page > 1" class="admin-table-footer">
              <span class="admin-table-count">Página {{ meta.current_page }} de {{ meta.last_page }} — {{ meta.total }} total</span>
              <div class="admin-pagination">
                <button class="admin-page-btn" :disabled="meta.current_page === 1" @click="cambiarPagina(meta.current_page - 1)">Anterior</button>
                <button class="admin-page-btn admin-page-btn--active">{{ meta.current_page }}</button>
                <button class="admin-page-btn" :disabled="meta.current_page === meta.last_page" @click="cambiarPagina(meta.current_page + 1)">Siguiente</button>
              </div>
            </div>
          </div>

          <aside class="detail-panel">
            <div class="detail-panel__header">
              <div>
                <p class="detail-panel__eyebrow">Detalle operativo</p>
                <h3 class="detail-panel__title">Venta seleccionada</h3>
              </div>
            </div>

            <div v-if="cargandoDetalle" class="detail-empty-state">
              Cargando expediente de venta...
            </div>

            <div v-else-if="!ventaDetalle" class="detail-empty-state">
              Selecciona una venta de la cola para revisar evidencia, cuenta bancaria y contexto del distribuidor.
            </div>

            <div v-else class="detail-stack">
              <section class="detail-card">
                <span class="detail-card__label">Consumidor</span>
                <strong>{{ ventaDetalle.consumidor?.nombre || 'Sin nombre' }}</strong>
                <p>{{ ventaDetalle.consumidor?.documento || 'Sin documento' }}</p>
                <p>{{ ventaDetalle.consumidor?.telefono || 'Sin telefono' }}</p>
              </section>

              <section class="detail-card">
                <span class="detail-card__label">Distribuidor</span>
                <strong>{{ ventaDetalle.distribuidor?.nombre || 'Sin distribuidor' }}</strong>
                <p>Rango: {{ ventaDetalle.distribuidor?.rango || 'Sin rango' }}</p>
                <p>Nivel de confianza: {{ ventaDetalle.distribuidor?.nivel_confianza ?? '—' }}</p>
              </section>

              <section class="detail-card">
                <span class="detail-card__label">Venta</span>
                <strong>{{ ventaDetalle.kit?.nombre || 'Kit no disponible' }}</strong>
                <p>Cantidad: {{ ventaDetalle.cantidad ?? 0 }}</p>
                <p>Monto total: {{ formatCurrency(ventaDetalle.monto_total) }}</p>
                <p>Precio unitario: {{ formatCurrency(ventaDetalle.kit?.precio_unitario) }}</p>
              </section>

              <section class="detail-card">
                <span class="detail-card__label">Cuenta bancaria usada</span>
                <strong>{{ ventaDetalle.cuenta_bancaria?.alias_cuenta || 'Sin cuenta asociada' }}</strong>
                <p>{{ ventaDetalle.cuenta_bancaria?.banco_nombre || 'Banco no disponible' }} · {{ ventaDetalle.cuenta_bancaria?.moneda_iso || '—' }}</p>
                <p>Titular: {{ ventaDetalle.cuenta_bancaria?.titular_cuenta || '—' }}</p>
                <p>{{ ventaDetalle.cuenta_bancaria?.instrucciones_pago || 'Sin instrucciones registradas.' }}</p>
              </section>

              <section class="detail-card">
                <span class="detail-card__label">Evidencia</span>
                <p>GPS: {{ formatCoordinate(ventaDetalle.evidencia?.gps_latitud) }}, {{ formatCoordinate(ventaDetalle.evidencia?.gps_longitud) }}</p>
                <p>Precision: {{ formatCoordinate(ventaDetalle.evidencia?.gps_precision_metros) }} m</p>
                <p>Huella: {{ ventaDetalle.evidencia?.huella_biometrica_ref || 'Sin referencia biometrica' }}</p>
                <div v-if="ventaDetalle.evidencia?.comprobante_foto_url" class="detail-card__actions">
                  <button
                    type="button"
                    class="detail-card__link detail-card__link--button"
                    @click="openReceiptModal(ventaDetalle.evidencia.comprobante_foto_url, buildReceiptLabel(ventaDetalle))"
                  >
                    Ver comprobante
                  </button>
                </div>
              </section>
            </div>
          </aside>
        </div>
      </div>

    <SaleReceiptModal
      :open="isReceiptModalOpen"
      :receipt-url="activeReceiptUrl"
      :receipt-label="activeReceiptLabel"
      @close="closeReceiptModal"
    />

    <!-- Modal Rechazar -->
    <div v-if="modalRechazar" class="modal-overlay" @click.self="modalRechazar = false">
      <div class="modal modal-sm">
        <div class="modal-header">
          <h2>Rechazar Venta</h2>
          <button class="modal-close" @click="modalRechazar = false">✕</button>
        </div>
        <div class="modal-body">
          <p>Cliente: <strong>{{ ventaSeleccionada?.consumidor_nombre ?? '—' }}</strong></p>
          <p>Kit: <strong>{{ ventaSeleccionada?.kit?.nombre ?? '—' }}</strong></p>
          <p>Monto: <strong>{{ formatCurrency(ventaSeleccionada?.monto_total_venta) }}</strong></p>
          <div class="form-group" style="margin-top:14px">
            <label>Motivo del rechazo *</label>
            <textarea v-model="motivoRechazo" placeholder="Explica por qué se rechaza esta venta..." class="form-input form-textarea"></textarea>
            <span v-if="errorMotivo" class="form-error">{{ errorMotivo }}</span>
          </div>
        </div>
        <div class="modal-footer">
          <button class="btn-secondary" @click="modalRechazar = false">Cancelar</button>
          <button class="btn-danger" @click="rechazar" :disabled="procesando !== null">
            {{ procesando !== null ? 'Procesando...' : 'Confirmar Rechazo' }}
          </button>
        </div>
      </div>
    </div>

  </AppShell>
</template>

<script setup lang="ts">
import { shallowRef, computed, onMounted, watch } from 'vue'
import { API_BASE_URL } from '@/app/apiClient'
import { useWorkspaceCurrency } from '@/composables/useWorkspaceCurrency'
import AppShell from '../../components/layout/AppShell.vue'
import BankValidationPanel from '@/features/validacion/components/BankValidationPanel.vue'
import SaleReceiptModal from '@/features/validacion/components/SaleReceiptModal.vue'
import DatePicker from '@/components/shared/DatePicker.vue'
import { useAuthenticatedSession } from '../../composables/useAuthenticatedSession'

const API_BASE = API_BASE_URL
const { authHeaders, logout: cerrarSesion } = useAuthenticatedSession()
const { ensureCurrencyLoaded, formatCurrency } = useWorkspaceCurrency()

const hdrs = () => authHeaders({ 'Content-Type': 'application/json' })

// ── State ──
const activeTab = shallowRef<'ventas' | 'banco' | 'catalogo'>('ventas')
const pendingBankCount = shallowRef(0)
interface CatalogOrderItem {
  id: number
  kit_id: number
  nombre: string | null
  campana_id: number | null
  cantidad: number
  precio_referencial: string
  importe: string
}

interface CatalogOrder {
  id: number
  codigo: string
  distribuidor: { membresia_id: number; nombre: string }
  entregado_en: string | null
  items: CatalogOrderItem[]
  base: number
  capital_cubierto: number
  para_revision: boolean
  motivo_revision: string | null
  estado_comisiones: 'pendiente_liberacion' | 'liberada' | 'retenida' | 'cancelada' | 'mixto' | 'sin_comisiones'
  comisiones_por_estado: Record<string, unknown> | unknown[]
}

const pedidosCatalogo = shallowRef<CatalogOrder[]>([])
const catalogoCargando = shallowRef(false)
const catalogoError = shallowRef('')
const catalogoReintentar = shallowRef(false)
const catalogoDesde = shallowRef('')
const catalogoHasta = shallowRef('')
const catalogoPagina = shallowRef(1)
const catalogoUltimaPagina = shallowRef(1)
const catalogoTotal = shallowRef(0)
const todasVentas = shallowRef<any[]>([])
const ventas      = shallowRef<any[]>([])
const cargando    = shallowRef(false)
const cargaFallida = shallowRef(false)
const procesando  = shallowRef<number | null>(null)
const errorMsg    = shallowRef('')
const successMsg  = shallowRef('')
const busqueda    = shallowRef('')
const fechaInicio    = shallowRef('')
const fechaFin       = shallowRef('')
watch(fechaInicio, (inicio) => {
  if (inicio && fechaFin.value && fechaFin.value < inicio) {
    fechaFin.value = ''
  }
})
const meta = shallowRef({ total: 0, current_page: 1, last_page: 1 })

const modalRechazar     = shallowRef(false)
const ventaSeleccionada = shallowRef<any>(null)
const motivoRechazo     = shallowRef('')
const errorMotivo       = shallowRef('')
const selectedVentaId   = shallowRef<number | null>(null)
const ventaDetalle      = shallowRef<any>(null)
const cargandoDetalle   = shallowRef(false)
const isReceiptModalOpen = shallowRef(false)
const activeReceiptUrl = shallowRef('')
const activeReceiptLabel = shallowRef('Comprobante de venta')

// ── Helpers ──
const getLoadErrorMessage = (status: number) =>
  status === 404
    ? 'Esta sección todavía no está disponible'
    : 'No pudimos cargar la información. Inténtalo de nuevo'

const catalogCommissionStateLabel = (state: CatalogOrder['estado_comisiones']) => ({
  pendiente_liberacion: 'Pendiente',
  liberada: 'Liberada',
  retenida: 'Retenida',
  cancelada: 'Cancelada',
  mixto: 'Mixto',
  sin_comisiones: 'Sin comisiones',
}[state])

const catalogReviewReason = (reason: string | null) => ({
  historico: 'Anterior a la activación del sistema',
  sin_credito: 'Sin crédito aprobado',
  sin_movimiento_credito: 'Sin movimiento de crédito',
  comision_cero: 'Comisión redondeada a 0,00',
  sin_registro: 'Sin registro de cálculo',
}[reason ?? ''] ?? reason ?? '')

const formatCatalogDelivery = (value: string | null) => {
  if (!value) return '—'
  const [datePart = '', timePart = ''] = value.split(' ')
  if (!datePart) return '—'
  const [yearPart, monthPart, dayPart] = datePart.split('-')
  if (yearPart === undefined || monthPart === undefined || dayPart === undefined) return '—'
  const year = Number(yearPart)
  const month = Number(monthPart)
  const day = Number(dayPart)
  const [hours = 0, minutes = 0, seconds = 0] = timePart.split(':').map(Number)
  const localDate = new Date(year, month - 1, day, hours, minutes, seconds)
  return localDate.toLocaleString('es-PE')
}

const coveragePercent = (order: CatalogOrder) =>
  order.base > 0 ? Math.min(100, Math.max(0, order.capital_cubierto / order.base * 100)) : 0

const clearCatalogPagination = () => {
  catalogoPagina.value = 1
  catalogoUltimaPagina.value = 1
  catalogoTotal.value = 0
}

const cargarPedidosCatalogo = async (page = 1) => {
  catalogoCargando.value = true
  catalogoError.value = ''
  catalogoReintentar.value = false

  const params = new URLSearchParams({ page: String(page) })
  if (catalogoDesde.value) params.set('desde', catalogoDesde.value)
  if (catalogoHasta.value) params.set('hasta', catalogoHasta.value)

  try {
    const response = await fetch(`${API_BASE}/workspace/admin/finanzas/pedidos-catalogo?${params.toString()}`, { headers: hdrs() })
    if (response.status === 401) {
      cerrarSesion()
      return
    }
    if (response.status === 403) {
      catalogoError.value = 'No tienes permiso para ver esta información'
      pedidosCatalogo.value = []
      clearCatalogPagination()
      return
    }
    if (response.status === 503) {
      catalogoError.value = 'El reporte todavía no está disponible. Inténtalo nuevamente más tarde.'
      catalogoReintentar.value = true
      pedidosCatalogo.value = []
      clearCatalogPagination()
      return
    }
    if (!response.ok) {
      catalogoError.value = 'No pudimos cargar los pedidos de catálogo. Inténtalo de nuevo.'
      pedidosCatalogo.value = []
      clearCatalogPagination()
      return
    }

    const json = await response.json()
    const paginator = json.data?.data
    pedidosCatalogo.value = paginator?.data ?? []
    catalogoPagina.value = paginator?.current_page ?? page
    catalogoUltimaPagina.value = paginator?.last_page ?? 1
    catalogoTotal.value = paginator?.total ?? pedidosCatalogo.value.length
  } catch {
    catalogoError.value = 'No pudimos cargar los pedidos de catálogo. Inténtalo de nuevo.'
    pedidosCatalogo.value = []
    clearCatalogPagination()
  } finally {
    catalogoCargando.value = false
  }
}

const actualizarCatalogoDesde = (value: string) => {
  catalogoDesde.value = value
  if (value && catalogoHasta.value && catalogoHasta.value < value) catalogoHasta.value = ''
  void cargarPedidosCatalogo(1)
}

const actualizarCatalogoHasta = (value: string) => {
  catalogoHasta.value = value
  void cargarPedidosCatalogo(1)
}

const formatFecha = (f: string) => {
  if (!f) return '—'
  const d = new Date(f)
  return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')} ${String(d.getHours()).padStart(2,'0')}:${String(d.getMinutes()).padStart(2,'0')}`
}

const nombreDistribuidor = (v: any) => {
  const u = v?.vendedor?.usuario
  return u ? `${u.nombre ?? ''} ${u.apellido ?? ''}`.trim() : '—'
}

const inicialesDistribuidor = (v: any) => {
  const u = v?.vendedor?.usuario
  if (!u) return '?'
  return ((u.nombre?.[0] ?? '') + (u.apellido?.[0] ?? '')).toUpperCase()
}

const nombrePatrocinador = (v: any) => {
  const ref = v?.vendedor?.referente?.usuario
  if (ref) return `${ref.nombre ?? ''} ${ref.apellido ?? ''}`.trim()
  return v?.lider_nombre ?? '—'
}

const labelEstado = (e: string) => ({
  pendiente: 'Pendiente', aprobada: 'Validada', rechazada: 'Rechazada'
}[e] ?? 'Pendiente')

const formatCoordinate = (value: string | number | null | undefined) => {
  if (value === null || value === undefined || value === '') return '—'
  return Number(value).toFixed(5)
}

const buildReceiptLabel = (venta: any) => venta?.numero_comprobante ?? `Comprobante venta #${venta?.id ?? ''}`.trim()

const hasReceipt = (receiptUrl: string | null | undefined) => typeof receiptUrl === 'string' && receiptUrl.trim().length > 0

const openReceiptModal = (receiptUrl: string | null | undefined, receiptLabel = 'Comprobante de venta') => {
  if (!hasReceipt(receiptUrl)) return
  activeReceiptUrl.value = String(receiptUrl).trim()
  activeReceiptLabel.value = receiptLabel
  isReceiptModalOpen.value = true
}

const closeReceiptModal = () => {
  isReceiptModalOpen.value = false
  activeReceiptUrl.value = ''
  activeReceiptLabel.value = 'Comprobante de venta'
}

const contarEstado = (estado: string) => todasVentas.value.filter(v => (v.estado ?? 'pendiente') === estado).length

// ── Filtrado ──
const ventasFiltradas = computed(() =>
  ventas.value.filter(v => {
    const matchBusq    = !busqueda.value ||
      (v.consumidor_nombre ?? '').toLowerCase().includes(busqueda.value.toLowerCase()) ||
      nombreDistribuidor(v).toLowerCase().includes(busqueda.value.toLowerCase()) ||
      (v.kit?.nombre ?? '').toLowerCase().includes(busqueda.value.toLowerCase())
    const ventaDate = v.capturado_at ? new Date(v.capturado_at) : null
    const fromDate = fechaInicio.value ? new Date(`${fechaInicio.value}T00:00:00`) : null
    const toDate = fechaFin.value ? new Date(`${fechaFin.value}T23:59:59`) : null
    const matchDesde = !fromDate || !ventaDate || ventaDate >= fromDate
    const matchHasta = !toDate || !ventaDate || ventaDate <= toDate
    return matchBusq && matchDesde && matchHasta
  })
)

// ── API ──
const cargarVentas = async (pagina = 1) => {
  cargando.value = true
  cargaFallida.value = false
  errorMsg.value = ''
  try {
    const params = new URLSearchParams({ page: String(pagina), per_page: '20' })
    const res  = await fetch(`${API_BASE}/workspace/admin/ventas/pendientes?${params.toString()}`, { headers: hdrs() })
    if (res.status === 401) { cerrarSesion(); return }
    if (!res.ok) {
      cargaFallida.value = true
      errorMsg.value = getLoadErrorMessage(res.status)
      return
    }

    const json = await res.json()
    if (json.status === 'success') {
      ventas.value      = json.data.data ?? json.data
      todasVentas.value = ventas.value
      meta.value = {
        total:        json.data.total        ?? ventas.value.length,
        current_page: json.data.current_page ?? 1,
        last_page:    json.data.last_page    ?? 1,
      }

      if (selectedVentaId.value != null) {
        const stillVisible = ventas.value.some((venta) => venta.id === selectedVentaId.value)
        if (!stillVisible) {
          selectedVentaId.value = null
          ventaDetalle.value = null
        }
      }

      if (selectedVentaId.value == null && ventas.value.length > 0) {
        await seleccionarVenta(ventas.value[0].id)
      }
    } else {
      cargaFallida.value = true
      errorMsg.value = getLoadErrorMessage(res.status)
    }
  } catch {
    cargaFallida.value = true
    errorMsg.value = getLoadErrorMessage(0)
  } finally {
    cargando.value = false
  }
}

const seleccionarVenta = async (ventaId: number) => {
  selectedVentaId.value = ventaId
  cargandoDetalle.value = true

  try {
    const res = await fetch(`${API_BASE}/workspace/admin/ventas/${ventaId}`, { headers: hdrs() })
    if (res.status === 401) { cerrarSesion(); return }
    if (!res.ok) {
      errorMsg.value = getLoadErrorMessage(res.status)
      return
    }

    const json = await res.json()

    if (json.status === 'success') {
      ventaDetalle.value = json.data
    } else {
      errorMsg.value = getLoadErrorMessage(res.status)
    }
  } catch {
    errorMsg.value = getLoadErrorMessage(0)
  } finally {
    cargandoDetalle.value = false
  }
}

const aprobar = async (v: any) => {
  procesando.value = v.id
  errorMsg.value   = ''
  try {
    const res  = await fetch(`${API_BASE}/workspace/admin/ventas/${v.id}/aprobar`, { method: 'POST', headers: hdrs() })
    const json = await res.json()
    if (res.ok && json.status === 'success') {
      successMsg.value = '✅ Venta aprobada correctamente.'
      setTimeout(() => { successMsg.value = '' }, 3000)
      await cargarVentas(meta.value.current_page)
    } else {
      errorMsg.value = 'No pudimos aprobar la venta. Inténtalo de nuevo.'
    }
  } catch {
    errorMsg.value = 'No pudimos aprobar la venta. Inténtalo de nuevo.'
  } finally {
    procesando.value = null
  }
}

const abrirModalRechazar = (v: any) => {
  ventaSeleccionada.value = v
  motivoRechazo.value     = ''
  errorMotivo.value       = ''
  modalRechazar.value     = true
}

const rechazar = async () => {
  if (!motivoRechazo.value.trim()) { errorMotivo.value = 'El motivo es obligatorio.'; return }
  if (!ventaSeleccionada.value) return
  procesando.value = ventaSeleccionada.value.id
  errorMsg.value   = ''
  try {
    const res  = await fetch(`${API_BASE}/workspace/admin/ventas/${ventaSeleccionada.value.id}/rechazar`, {
      method: 'POST', headers: hdrs(),
      body: JSON.stringify({ motivo: motivoRechazo.value })
    })
    const json = await res.json()
    if (res.ok && json.status === 'success') {
      successMsg.value    = '❌ Venta rechazada correctamente.'
      modalRechazar.value = false
      setTimeout(() => { successMsg.value = '' }, 3000)
      await cargarVentas(meta.value.current_page)
    } else {
      errorMsg.value = 'No pudimos rechazar la venta. Inténtalo de nuevo.'
    }
  } catch {
    errorMsg.value = 'No pudimos rechazar la venta. Inténtalo de nuevo.'
  } finally {
    procesando.value = null
  }
}

const cambiarPagina = (p: number) => cargarVentas(p)
onMounted(() => {
  void Promise.all([ensureCurrencyLoaded(), cargarVentas()])
})
</script>

<style>
html, body, #app { margin:0!important; padding:0!important; height:100%!important; background:#f4f6f9!important; font-family:'Segoe UI',Arial,sans-serif; }
</style>
<style scoped>
.dashboard-layout { display:flex; min-height:100vh; background:#f4f6f9; }
.sidebar { width:200px; background:#0f1b2d; display:flex; flex-direction:column; padding:0; position:fixed; top:0; left:0; height:100vh; z-index:100; border-right:1px solid #1a2d45; overflow-y:auto; }
.sidebar-logo { display:flex; flex-direction:column; align-items:center; justify-content:center; padding:20px 16px 16px; border-bottom:1px solid #1a2d45; gap:6px; }
.sidebar-logo-img { width:56px; height:56px; object-fit:contain; }
.sidebar-brand { font-size:13px; font-weight:800; color:#ffffff; letter-spacing:3px; }
.sidebar-section-label { font-size:10px; font-weight:700; color:#4a6080; letter-spacing:1.5px; text-transform:uppercase; padding:14px 18px 6px; }
.sidebar-nav { display:flex; flex-direction:column; gap:2px; padding:0 10px; }
.nav-item { display:flex; align-items:center; gap:10px; padding:9px 12px; border-radius:8px; color:#6b8aaa; text-decoration:none; font-size:13px; font-weight:500; transition:background 0.2s,color 0.2s; white-space:nowrap; }
.nav-item:hover { background:#162236; color:#a0c4e8; }
.nav-item.active { background:#1a3a5c; color:#4ab8f5; font-weight:600; }
.nav-item.nav-logout { color:#ef4444; }
.nav-item.nav-logout:hover { background:#2a1010; color:#f87171; }
.sidebar-bottom { display:flex; flex-direction:column; gap:2px; padding:0 10px 16px; }
.main-content { margin-left:200px; flex:1; display:flex; flex-direction:column; min-height:100vh; }
.topbar { background:white; height:56px; display:flex; align-items:center; padding:0 24px; gap:16px; border-bottom:1px solid #eee; position:sticky; top:0; z-index:50; }
.topbar-left { min-width:200px; }
.breadcrumb { font-size:13px; color:#999; }
.breadcrumb strong { color:#333; }
.topbar-center { flex:1; display:flex; justify-content:center; }
.search-box { display:flex; align-items:center; gap:8px; background:#f4f6f9; border-radius:20px; padding:6px 14px; width:280px; }
.search-input { border:none; background:transparent; outline:none; font-size:13px; color:#333; width:100%; }
.topbar-right { display:flex; align-items:center; gap:16px; min-width:220px; justify-content:flex-end; }
.user-info { display:flex; align-items:center; gap:10px; }
.user-avatar { width:36px; height:36px; border-radius:50%; background:linear-gradient(135deg,#4ab8f5,#1a6ab5); color:white; font-weight:700; font-size:14px; display:flex; align-items:center; justify-content:center; }
.user-details { display:flex; flex-direction:column; }
.user-name { font-size:13px; font-weight:600; color:#333; }
.user-email { font-size:11px; color:#999; }
.notif-btn { position:relative; background:none; border:none; cursor:pointer; color:#666; padding:6px; }
.notif-badge { position:absolute; top:2px; right:2px; background:#ef4444; color:white; font-size:9px; width:14px; height:14px; border-radius:50%; display:flex; align-items:center; justify-content:center; }
.view-switcher { display:flex; gap:10px; flex-wrap:wrap; }
.view-switcher__tab { display:flex; align-items:center; gap:10px; padding:10px 14px; border-radius:999px; border:1px solid #dbe4f0; background:white; color:#516072; font-size:12px; font-weight:700; cursor:pointer; }
.view-switcher__tab--active { background:#1a3a5c; color:white; border-color:#1a3a5c; box-shadow:0 10px 22px rgba(26,58,92,0.18); }
.view-switcher__count { display:inline-flex; align-items:center; justify-content:center; min-width:22px; height:22px; padding:0 8px; border-radius:999px; background:rgba(74,184,245,0.12); color:inherit; font-size:11px; }
.catalog-validation-panel { min-width:0; background:#fff; border:1px solid #e2e8f0; border-radius:12px; padding:18px; box-shadow:0 2px 8px rgba(0,0,0,0.06); }
.catalog-validation-toolbar { display:flex; flex-wrap:wrap; gap:12px; margin-bottom:16px; }
.catalog-validation-toolbar :deep(.date-picker) { min-width:180px; }
.catalog-validation-error { display:flex; flex-wrap:wrap; align-items:center; justify-content:space-between; gap:12px; margin-bottom:14px; padding:12px 14px; border:1px solid #fecaca; border-radius:8px; background:#fef2f2; color:#991b1b; font-size:13px; }
.catalog-retry-button { padding:7px 12px; border:1px solid #b91c1c; border-radius:7px; background:#fff; color:#991b1b; font-weight:700; cursor:pointer; }
.catalog-retry-button:disabled { opacity:.6; cursor:wait; }
.catalog-validation-table { min-width:1040px; }
.catalog-validation-table td { min-width:100px; }
.catalog-items-details { margin-top:5px; }
.catalog-items-details summary { color:#1a6ab5; cursor:pointer; font-weight:600; }
.catalog-items-details ul { min-width:230px; padding-left:18px; line-height:1.6; }
.catalog-coverage-cell { min-width:150px; }
.catalog-coverage-track { height:7px; margin-top:6px; overflow:hidden; border-radius:99px; background:#e2e8f0; }
.catalog-coverage-track span { display:block; height:100%; border-radius:inherit; background:#2563eb; }
.catalog-commission-badge, .catalog-review-badge { display:inline-flex; padding:4px 8px; border-radius:999px; font-size:11px; font-weight:700; white-space:nowrap; }
.catalog-commission-badge--pendiente_liberacion { background:#fef3c7; color:#92400e; }
.catalog-commission-badge--liberada { background:#dcfce7; color:#166534; }
.catalog-commission-badge--retenida { background:#ffedd5; color:#c2410c; }
.catalog-commission-badge--cancelada { background:#e5e7eb; color:#4b5563; }
.catalog-commission-badge--mixto { background:#dbeafe; color:#1d4ed8; }
.catalog-commission-badge--sin_comisiones { background:#f3f4f6; color:#6b7280; }
.catalog-review-row { background:#fff7ed; }
.catalog-review-row:hover { background:#ffedd5 !important; }
.catalog-review-badge { background:#ffedd5; color:#9a3412; }
.catalog-review-reason { display:block; margin-top:5px; color:#7c2d12; line-height:1.4; }
.catalog-skeleton-row td { padding:14px 12px; }
.catalog-skeleton { display:block; width:100%; min-width:52px; height:12px; border-radius:999px; background:linear-gradient(90deg,#edf2f7 25%,#f8fafc 50%,#edf2f7 75%); background-size:200% 100%; animation:catalog-skeleton-pulse 1.2s ease-in-out infinite; }
@keyframes catalog-skeleton-pulse { to { background-position:-200% 0; } }
.content-layout { display:flex; gap:20px; align-items:flex-start; }
.filters-panel { width:200px; flex-shrink:0; background:white; border-radius:12px; padding:18px; box-shadow:0 2px 8px rgba(0,0,0,0.06); }
.filters-title { font-size:14px; font-weight:700; color:#1a1a1a; margin:0 0 14px; }
.estado-counters { display:flex; flex-direction:column; gap:6px; margin-bottom:16px; }
.counter-item { display:flex; justify-content:space-between; align-items:center; padding:6px 10px; border-radius:6px; font-size:12px; font-weight:600; }
.counter-pendiente { background:#fef3c7; color:#b45309; }
.counter-validada  { background:#dcfce7; color:#166534; }
.counter-rechazada { background:#fee2e2; color:#991b1b; }
.counter-badge { font-size:13px; font-weight:700; }
.filter-section { margin-bottom:16px; }
.filter-label { font-size:11px; font-weight:700; color:#888; text-transform:uppercase; letter-spacing:1px; display:block; margin-bottom:8px; }
.filter-disabled { margin:0; color:#7a8598; font-size:13px; cursor:not-allowed; }
.filter-options { display:flex; flex-direction:column; gap:6px; }
.filter-radio { display:flex; align-items:center; gap:8px; font-size:13px; color:#444; cursor:pointer; padding:5px 8px; border-radius:6px; transition:background 0.15s; }
.filter-radio input { display:none; }
.filter-radio.active { background:#eff6ff; color:#1a6ab5; font-weight:600; }
.radio-dot { width:10px; height:10px; border-radius:50%; flex-shrink:0; }
.date-label { font-size:11px; color:#888; display:block; margin-bottom:4px; }
.date-input { width:100%; border:1px solid #e2e8f0; border-radius:6px; padding:6px 10px; font-size:12px; color:#333; outline:none; box-sizing:border-box; }
.table-area { flex:1; background:white; border-radius:12px; padding:20px; box-shadow:0 2px 8px rgba(0,0,0,0.06); }
.detail-panel { width:320px; flex-shrink:0; background:white; border-radius:12px; padding:20px; box-shadow:0 2px 8px rgba(0,0,0,0.06); }
.detail-panel__header { margin-bottom:14px; }
.detail-panel__eyebrow { color:#8c5f2c; font-size:10px; font-weight:700; letter-spacing:0.14em; text-transform:uppercase; }
.detail-panel__title { margin:6px 0 0; font-size:16px; font-weight:700; color:#1a1a1a; }
.detail-empty-state { border:1px dashed #d7dfeb; border-radius:10px; padding:18px; color:#7a8598; font-size:12px; line-height:1.6; background:#fafcff; }
.detail-stack { display:flex; flex-direction:column; gap:12px; }
.detail-card { border:1px solid #edf2f7; border-radius:12px; padding:14px; background:#fbfdff; }
.detail-card__label { display:block; margin-bottom:8px; color:#7a8598; font-size:10px; font-weight:700; letter-spacing:0.12em; text-transform:uppercase; }
.detail-card strong { display:block; color:#172033; font-size:13px; margin-bottom:4px; }
.detail-card p { margin:4px 0 0; color:#526074; font-size:12px; line-height:1.5; }
.detail-card__actions { display:flex; gap:10px; margin-top:10px; }
.detail-card__link { display:inline-flex; margin-top:10px; color:#1a6ab5; font-size:12px; font-weight:600; text-decoration:none; }
.detail-card__link:hover { text-decoration:underline; }
.detail-card__link--button { margin-top:0; padding:0; border:none; background:none; cursor:pointer; }
.table-toolbar { margin-bottom:14px; }
.search-wide { width:100%; }
.loading-state { display:flex; align-items:center; justify-content:center; gap:12px; padding:60px; color:#999; font-size:13px; }
.spinner { width:20px; height:20px; border:2px solid #e2e8f0; border-top-color:#4ab8f5; border-radius:50%; animation:spin 0.7s linear infinite; }
@keyframes spin { to { transform:rotate(360deg); } }
.table-wrap { overflow-x:auto; }
.data-table { width:100%; border-collapse:collapse; font-size:12px; }
.data-table thead tr { background:#1a1a2e; color:white; }
.data-table th { padding:10px 12px; text-align:left; font-weight:600; font-size:11px; white-space:nowrap; }
.data-table tbody tr { border-bottom:1px solid #f0f0f0; transition:background 0.15s; }
.data-table tbody tr:hover { background:#f8fafc; }
.tr-clickable { cursor:pointer; }
.tr-clickable--active { background:#eff6ff; }
.data-table td { padding:10px 12px; vertical-align:middle; }
.cliente-info { display:flex; flex-direction:column; }
.cliente-name { font-weight:600; color:#1a1a1a; font-size:12px; }
.cliente-doc { font-size:10px; color:#999; }
.td-fecha { color:#888; font-size:11px; white-space:nowrap; }
.td-kit { font-weight:600; color:#333; font-size:12px; }
.td-center { text-align:center; }
.td-monto { font-weight:700; color:#1a1a1a; }
.td-lider { color:#555; font-size:12px; }
.td-banco { font-weight:600; color:#1a6ab5; font-size:12px; }
.vendedor-info { display:flex; align-items:center; gap:6px; }
.vendedor-avatar { width:28px; height:28px; border-radius:50%; background:linear-gradient(135deg,#4ab8f5,#1a6ab5); color:white; font-weight:700; font-size:10px; display:flex; align-items:center; justify-content:center; flex-shrink:0; }
.vendedor-name { font-weight:600; color:#1a1a1a; font-size:12px; }
.comprobante-link { display:flex; align-items:center; gap:4px; color:#4ab8f5; text-decoration:none; font-size:11px; font-weight:600; }
.comprobante-link:hover { text-decoration:underline; }
.comprobante-link--button { padding:0; border:none; background:none; cursor:pointer; }
.text-muted { color:#999; font-size:12px; }
.badge { display:inline-block; padding:3px 10px; border-radius:20px; font-size:11px; font-weight:600; white-space:nowrap; }
.est-pendiente { background:#fef3c7; color:#b45309; }
.est-aprobada  { background:#dcfce7; color:#166534; }
.est-rechazada { background:#fee2e2; color:#991b1b; }
.acciones { display:flex; gap:4px; }
.btn-aprobar { display:flex; align-items:center; gap:3px; padding:4px 10px; border:none; border-radius:6px; background:#dcfce7; color:#166534; font-size:11px; font-weight:600; cursor:pointer; }
.btn-aprobar:hover { background:#bbf7d0; }
.btn-aprobar:disabled { opacity:0.5; cursor:not-allowed; }
.btn-rechazar { display:flex; align-items:center; gap:3px; padding:4px 10px; border:none; border-radius:6px; background:#fee2e2; color:#991b1b; font-size:11px; font-weight:600; cursor:pointer; }
.btn-rechazar:hover { background:#fecaca; }
.empty-state { text-align:center; color:#999; padding:40px; font-size:13px; }
.empty-state-content { display:flex; align-items:center; justify-content:center; gap:10px; }
.empty-state-content svg { flex-shrink:0; }
.admin-page-btn--active { background:#1a6ab5; color:white; border-color:#1a6ab5; }
.modal-overlay { position:fixed; inset:0; background:rgba(0,0,0,0.5); display:flex; align-items:center; justify-content:center; z-index:200; }
.modal { background:white; border-radius:12px; width:480px; max-width:95vw; box-shadow:0 20px 60px rgba(0,0,0,0.2); max-height:90vh; overflow-y:auto; }
.modal-sm { width:420px; }
.modal-header { display:flex; align-items:center; justify-content:space-between; padding:20px 24px 0; }
.modal-header h2 { font-size:16px; font-weight:700; color:#1a1a1a; margin:0; }
.modal-close { background:none; border:none; cursor:pointer; font-size:18px; color:#999; }
.modal-body { padding:20px 24px; display:flex; flex-direction:column; gap:10px; }
.modal-body p { font-size:13px; color:#555; margin:0; }
.modal-footer { display:flex; justify-content:flex-end; gap:10px; padding:0 24px 20px; }
.btn-secondary { padding:9px 18px; border:1px solid #ddd; border-radius:8px; background:white; font-size:13px; font-weight:600; color:#555; cursor:pointer; }
.btn-danger { padding:9px 18px; border:none; border-radius:8px; background:#ef4444; font-size:13px; font-weight:600; color:white; cursor:pointer; }
.btn-danger:disabled { opacity:0.6; cursor:not-allowed; }
.form-group { display:flex; flex-direction:column; gap:6px; }
.form-group label { font-size:12px; font-weight:600; color:#555; }
.form-input { border:1px solid #e2e8f0; border-radius:8px; padding:9px 12px; font-size:13px; color:#333; outline:none; width:100%; box-sizing:border-box; }
.form-textarea { resize:vertical; min-height:80px; }
.form-error { font-size:11px; color:#ef4444; }
@media (max-width: 768px) { .validacion-page.admin-list-page { padding:14px; } }
@media (max-width: 1280px) { .content-layout { flex-direction:column; } .filters-panel, .detail-panel { width:100%; } }
</style>
