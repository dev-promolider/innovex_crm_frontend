<script setup lang="ts">
import { computed, onMounted, reactive, shallowRef } from 'vue'
import apiClient from '@/app/apiClient'
import DatePicker from '@/components/shared/DatePicker.vue'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'
import { useWorkspaceCurrency } from '@/composables/useWorkspaceCurrency'
import { getApiErrorMessage } from '@/utils/apiErrorMessage'
import { formatDateTime } from '@/utils/formatters'

interface ComisionItem {
  id: number
  estado: string
  origen: 'venta' | 'catalogo'
  referencia: { tipo: string; id: number }
  nivel_cascada: number
  porcentaje_aplicado: number
  monto_base_calculo: number
  monto_comision: number
  created_at: string | null
  liberada_at: string | null
  pedido_catalogo: {
    id: number
    codigo?: string | null
    estado_liberacion: string | null
    items: Array<{
      id: number
      kit_id: number
      nombre: string | null
      campana_id: number | null
      cantidad: number
      precio_referencial: string
      importe: string
    }>
    base: number
    capital_cubierto: number
    para_revision: boolean
    motivo_revision: string | null
    estado_comisiones: string
    comisiones_por_estado: Record<string, unknown> | unknown[]
  } | null
  beneficiario: {
    membresia_id: number | null
    nombre: string
    email: string | null
    rango: string | null
  }
  venta?: {
    id: number | null
    estado: string | null
    monto_total_venta: number
    capturado_at: string | null
    campana: string | null
    kit: string | null
  } | null
}

interface Pagination<T> {
  data: T[]
  current_page: number
  last_page: number
  total: number
}

interface ComisionesResponse {
  status: string
  data: {
    comisiones: Pagination<ComisionItem>
    totales_por_estado: Record<string, { cantidad: number; monto: number }>
    totales_por_beneficiario: Array<{ membresia_id: number; nombre: string; cantidad: number; monto: number }>
  }
}

interface FilterOption {
  id: number
  label: string
}

interface MembresiaListItem {
  id: number
  nombre?: string | null
  usuario?: { nombre?: string | null; apellido?: string | null } | null
}

interface CampanaListItem {
  id: number
  nombre: string
}

const { authHeaders } = useAuthenticatedSession()
const membresiaOptions = shallowRef<FilterOption[]>([])
const campanaOptions = shallowRef<FilterOption[]>([])
const isLoading = shallowRef(false)
const errorMessage = shallowRef('')
const comisiones = shallowRef<ComisionItem[]>([])
const totalsByState = shallowRef<Record<string, { cantidad: number; monto: number }>>({})
const topBeneficiaries = shallowRef<ComisionesResponse['data']['totales_por_beneficiario']>([])
const pagination = reactive({ current_page: 1, last_page: 1, total: 0 })
const filters = reactive({
  estado: 'todos',
  origen: 'todos',
  desde: '',
  hasta: '',
  membresia_id: '',
  campana_id: '',
})

const { ensureCurrencyLoaded, formatCurrency: formatMoney } = useWorkspaceCurrency()

const formatDate = (value: string | null | undefined) =>
  formatDateTime(value)

const commissionOrigin = (commission: ComisionItem): 'venta' | 'catalogo' => commission.origen

const originLabel = (commission: ComisionItem) =>
  commissionOrigin(commission) === 'catalogo' ? 'Catálogo' : 'Venta'

const commissionStateLabel = (state: string) => ({
  pendiente: 'Pendiente',
  pendiente_liberacion: 'Pendiente',
  liberada: 'Liberada',
  para_revision: 'Para revisión',
}[state] ?? state.replaceAll('_', ' '))

const updateDateFrom = (value: string) => {
  filters.desde = value
  if (value && filters.hasta && filters.hasta < value) {
    filters.hasta = ''
  }
  void loadCommissions(1)
}

const updateDateTo = (value: string) => {
  filters.hasta = value
  void loadCommissions(1)
}

const totalAmount = computed(() =>
  Object.values(totalsByState.value).reduce((acc, item) => acc + item.monto, 0),
)

const loadFilterOptions = async () => {
  try {
    const { data } = await apiClient.get<{ data: { data: MembresiaListItem[] } }>(
      '/workspace/admin/distribuidores',
      { headers: authHeaders(), params: { page: 1, per_page: 100 } },
    )
    membresiaOptions.value = (data.data.data ?? []).map((item) => ({
      id: item.id,
      label: item.nombre?.trim()
        || `${item.usuario?.nombre ?? ''} ${item.usuario?.apellido ?? ''}`.trim()
        || `Membresía ${item.id}`,
    }))
  } catch (error) {
    membresiaOptions.value = []
    errorMessage.value = getApiErrorMessage(error)
  }

  try {
    const options: FilterOption[] = []
    let page = 1
    let lastPage = 1

    do {
      const { data } = await apiClient.get<{ data: { data: CampanaListItem[]; last_page: number } }>(
        '/workspace/admin/campanas',
        { headers: authHeaders(), params: { page } },
      )
      options.push(...(data.data.data ?? []).map((item) => ({ id: item.id, label: item.nombre })))
      lastPage = data.data.last_page ?? 1
      page += 1
    } while (page <= lastPage)

    campanaOptions.value = options
  } catch (error) {
    campanaOptions.value = []
    errorMessage.value = getApiErrorMessage(error)
  }
}

const loadCommissions = async (page = 1) => {
  isLoading.value = true
  errorMessage.value = ''

  try {
    const response = await apiClient.get<ComisionesResponse>('/workspace/admin/finanzas/comisiones', {
      headers: authHeaders(),
      params: {
        page,
        estado: filters.estado && filters.estado !== 'todos' ? filters.estado : undefined,
        origen: filters.origen,
        desde: filters.desde || undefined,
        hasta: filters.hasta || undefined,
        membresia_id: filters.membresia_id || undefined,
        campana_id: filters.campana_id || undefined,
      },
    })

    comisiones.value = response.data.data.comisiones.data ?? []
    totalsByState.value = response.data.data.totales_por_estado ?? {}
    topBeneficiaries.value = response.data.data.totales_por_beneficiario ?? []
    pagination.current_page = response.data.data.comisiones.current_page
    pagination.last_page = response.data.data.comisiones.last_page
    pagination.total = response.data.data.comisiones.total
  } catch (error) {
    errorMessage.value = getApiErrorMessage(error)
  } finally {
    isLoading.value = false
  }
}

onMounted(() => {
  void loadFilterOptions()
  void ensureCurrencyLoaded().then(() => loadCommissions())
})
</script>

<template>
  <section class="commissions-panel">
    <div class="commissions-toolbar">
      <div>
        <h3>Reporte de comisiones</h3>
        <p>Comisiones por distribuidor, campaña y estado de liberación.</p>
      </div>
      <button class="admin-btn admin-btn--outline" type="button" :disabled="isLoading" @click="loadCommissions(pagination.current_page)">
        {{ isLoading ? 'Actualizando...' : 'Actualizar' }}
      </button>
    </div>

    <div class="commission-filters">
      <label class="commission-filter-field">
        <span>Origen</span>
        <select v-model="filters.origen" class="admin-select-filter" @change="loadCommissions(1)">
          <option value="todos">Todos los orígenes</option>
          <option value="venta">Venta</option>
          <option value="catalogo">Catálogo</option>
        </select>
      </label>
      <select v-model="filters.estado" class="admin-select-filter" @change="loadCommissions(1)">
        <option value="todos">Todos los estados</option>
        <option value="pendiente_liberacion">Pendiente liberación</option>
        <option value="liberada">Liberada</option>
        <option value="retenida">Retenida</option>
        <option value="cancelada">Cancelada</option>
      </select>
      <DatePicker
        id="commissions-date-from"
        class="commission-date-picker"
        :model-value="filters.desde"
        label="Desde"
        :range-start="filters.desde"
        :range-end="filters.hasta"
        @update:model-value="updateDateFrom"
      />
      <DatePicker
        id="commissions-date-to"
        class="commission-date-picker"
        :model-value="filters.hasta"
        label="Hasta"
        :min="filters.desde"
        :range-start="filters.desde"
        :range-end="filters.hasta"
        @update:model-value="updateDateTo"
      />
      <label class="commission-filter-field">
        <span>Membresía</span>
        <select v-model="filters.membresia_id" class="admin-select-filter" @change="loadCommissions(1)">
          <option value="">Todas</option>
          <option v-for="option in membresiaOptions" :key="option.id" :value="String(option.id)">{{ option.label }}</option>
        </select>
      </label>
      <label class="commission-filter-field">
        <span>Campaña</span>
        <select v-model="filters.campana_id" class="admin-select-filter" @change="loadCommissions(1)">
          <option value="">Todas</option>
          <option v-for="option in campanaOptions" :key="option.id" :value="String(option.id)">{{ option.label }}</option>
        </select>
      </label>
    </div>

    <div v-if="errorMessage" class="admin-alert admin-alert--error">{{ errorMessage }}</div>

    <div class="commission-summary">
      <article class="summary-card">
        <strong>{{ formatMoney(totalAmount) }}</strong>
        <span>Total filtrado</span>
      </article>
      <article v-for="(total, state) in totalsByState" :key="state" class="summary-card">
        <strong>{{ formatMoney(total.monto) }}</strong>
        <span>{{ state }} · {{ total.cantidad }}</span>
      </article>
    </div>

    <div class="commission-layout">
      <div class="commission-table-wrap">
        <table class="admin-data-table">
          <thead>
            <tr>
              <th>Origen</th>
              <th>Beneficiario</th>
              <th>Venta / pedido</th>
              <th>Campaña</th>
              <th>Estado</th>
              <th>Monto</th>
              <th>Fecha</th>
            </tr>
          </thead>
          <tbody :aria-busy="isLoading">
            <template v-if="isLoading">
              <tr v-for="row in 3" :key="`skeleton-${row}`" class="commission-skeleton-row">
                <td v-for="column in 7" :key="column"><span class="commission-skeleton" /></td>
              </tr>
            </template>
            <template v-else>
              <tr v-if="comisiones.length === 0">
                <td colspan="7" class="admin-empty-state">Sin comisiones para estos filtros.</td>
              </tr>
              <tr v-for="comision in comisiones" :key="comision.id">
                <td>
                  <span class="commission-origin-badge" :class="`commission-origin-badge--${commissionOrigin(comision)}`">
                    {{ originLabel(comision) }}
                  </span>
                </td>
                <td>
                  <strong>{{ comision.beneficiario.nombre || 'Sin beneficiario' }}</strong>
                  <small>{{ comision.beneficiario.rango || 'Sin rango' }}</small>
                </td>
                <td>
                  <template v-if="comision.origen === 'catalogo'">
                    <strong>{{ comision.pedido_catalogo?.codigo ?? 'Pedido de catálogo' }}</strong>
                    <small>Base del pedido: {{ formatMoney(comision.pedido_catalogo?.base ?? 0) }}</small>
                    <small>
                      Capital cubierto:
                      {{ comision.pedido_catalogo ? formatMoney(comision.pedido_catalogo.capital_cubierto) : '—' }}
                    </small>
                    <small v-if="comision.pedido_catalogo?.estado_liberacion">
                      Liberación: {{ commissionStateLabel(comision.pedido_catalogo.estado_liberacion) }}
                    </small>
                    <span v-if="comision.pedido_catalogo?.para_revision" class="commission-review-badge">Para revisión</span>
                    <small v-if="comision.pedido_catalogo?.para_revision && comision.pedido_catalogo.motivo_revision">
                      {{ comision.pedido_catalogo.motivo_revision }}
                    </small>
                  </template>
                  <template v-else>
                    #{{ comision.venta?.id ?? '—' }} · {{ formatMoney(comision.venta?.monto_total_venta ?? 0) }}
                  </template>
                </td>
                <td>{{ comision.venta?.campana || (commissionOrigin(comision) === 'catalogo' ? 'Catálogo' : 'Sin campaña') }}</td>
                <td><span class="commission-badge">{{ commissionStateLabel(comision.estado) }}</span></td>
                <td>{{ formatMoney(comision.monto_comision) }}</td>
                <td>{{ formatDate(comision.created_at) }}</td>
              </tr>
            </template>
          </tbody>
        </table>

        <div v-if="pagination.last_page > 1" class="admin-table-footer">
          <span>Página {{ pagination.current_page }} de {{ pagination.last_page }} · {{ pagination.total }} registros</span>
          <div class="admin-pagination">
            <button class="admin-page-btn" :disabled="pagination.current_page === 1" @click="loadCommissions(pagination.current_page - 1)">Anterior</button>
            <button class="admin-page-btn admin-page-btn--active">{{ pagination.current_page }}</button>
            <button class="admin-page-btn" :disabled="pagination.current_page === pagination.last_page" @click="loadCommissions(pagination.current_page + 1)">Siguiente</button>
          </div>
        </div>
      </div>

      <aside class="beneficiary-panel">
        <h4>Top beneficiarios</h4>
        <div v-if="topBeneficiaries.length === 0" class="admin-empty-state">Sin datos.</div>
        <div v-for="item in topBeneficiaries" :key="item.membresia_id" class="beneficiary-row">
          <span>{{ item.nombre || `Membresía ${item.membresia_id}` }}</span>
          <strong>{{ formatMoney(item.monto) }}</strong>
        </div>
      </aside>
    </div>
  </section>
</template>

<style scoped>
.commissions-panel,
.commission-table-wrap,
.beneficiary-panel {
  border: 1px solid #e2e8f0;
  border-radius: 18px;
  background: #fff;
  padding: 18px;
}

.commissions-toolbar,
.commission-filters,
.commission-summary,
.commission-layout,
.admin-table-footer,
.beneficiary-row {
  display: flex;
  gap: 12px;
}

.commissions-toolbar,
.admin-table-footer,
.beneficiary-row {
  align-items: center;
  justify-content: space-between;
}

.commissions-toolbar h3,
.beneficiary-panel h4 {
  margin: 0;
  color: #0f172a;
}

.commissions-toolbar p {
  margin: 4px 0 0;
  color: #64748b;
}

.commission-filters,
.commission-summary {
  flex-wrap: wrap;
  margin-top: 16px;
}

.commission-filters > .commission-date-picker {
  flex: 1 1 165px;
  width: auto;
  min-width: 165px;
}

.commission-filter-field {
  display: flex;
  flex-direction: column;
  gap: 4px;
  font-size: 12px;
}

.admin-input {
  min-height: 38px;
  border: 1px solid #d8e2ef;
  border-radius: 10px;
  padding: 0 12px;
}

.summary-card {
  min-width: 160px;
  padding: 14px;
  border-radius: 14px;
  background: #f8fafc;
  border: 1px solid #e2e8f0;
}

.summary-card strong,
.summary-card span,
.admin-data-table small {
  display: block;
}

.summary-card span,
.admin-data-table small {
  color: #64748b;
  font-size: 12px;
}

.commission-layout {
  align-items: flex-start;
  margin-top: 16px;
}

.commission-table-wrap {
  flex: 1;
  overflow-x: auto;
}

.beneficiary-panel {
  width: 280px;
}

.beneficiary-row {
  padding: 12px 0;
  border-bottom: 1px solid #edf2f7;
}

.commission-badge {
  display: inline-flex;
  padding: 5px 8px;
  border-radius: 999px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 700;
}

.commission-origin-badge {
  display: inline-flex;
  padding: 5px 8px;
  border-radius: 999px;
  font-size: 11px;
  font-weight: 700;
  white-space: nowrap;
}

.commission-origin-badge--venta {
  background: #eff6ff;
  color: #1d4ed8;
}

.commission-origin-badge--catalogo {
  background: #f3e8ff;
  color: #7e22ce;
}

.commission-review-badge {
  display: inline-flex;
  margin-top: 5px;
  padding: 4px 7px;
  border-radius: 999px;
  background: #ffedd5;
  color: #9a3412;
  font-size: 10px;
  font-weight: 700;
}

.commission-skeleton-row td {
  padding: 12px 8px;
}

.commission-skeleton {
  display: block;
  width: min(100%, 120px);
  height: 12px;
  border-radius: 999px;
  background: linear-gradient(90deg, #edf2f7 25%, #f8fafc 50%, #edf2f7 75%);
  background-size: 200% 100%;
  animation: commission-skeleton-pulse 1.2s ease-in-out infinite;
}

@keyframes commission-skeleton-pulse {
  to { background-position: -200% 0; }
}

@media (max-width: 980px) {
  .commission-layout {
    flex-direction: column;
  }

  .beneficiary-panel {
    width: 100%;
  }
}
</style>
