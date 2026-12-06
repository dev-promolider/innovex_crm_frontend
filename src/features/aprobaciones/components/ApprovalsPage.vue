<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import ApiErrorState from '@/components/shared/ApiErrorState.vue'
import AppModal from '@/components/shared/AppModal.vue'
import { formatDateTime } from '@/utils/formatters'
import ApprovalDetailDialog from './ApprovalDetailDialog.vue'
import ApprovalsTable from './ApprovalsTable.vue'
import { useWorkspaceApprovalsApi } from '../composables/useWorkspaceApprovalsApi'

type Action = 'aprobar' | 'rechazar' | 'suspender' | 'reactivar'
const {
  approvals, statistics, approvalDetail, isLoading, isDetailLoading, mutatingApprovalId,
  errorMessage, detailErrorMessage, successMessage, lastUpdated, clearMessages,
  refresh, fetchApprovalDetail, mutate,
} = useWorkspaceApprovalsApi()

const filters = reactive({ search: '', status: 'todos', rank: 'todos', from: '', to: '' })
const debouncedSearch = ref('')
const page = ref(1)
const pageSize = 20
const detailOpen = ref(false)
const selectedId = ref<number | null>(null)
const action = ref<Action | null>(null)
const actionId = ref<number | null>(null)
const reason = ref('')
let searchTimer: ReturnType<typeof setTimeout> | undefined

watch(() => filters.search, value => {
  clearTimeout(searchTimer)
  searchTimer = setTimeout(() => { debouncedSearch.value = value.trim().toLocaleLowerCase() }, 300)
})
watch(() => [debouncedSearch.value, filters.status, filters.rank, filters.from, filters.to], () => { page.value = 1 })
onBeforeUnmount(() => clearTimeout(searchTimer))

const ranks = computed(() => {
  const found = new Map<number, string>()
  approvals.value.forEach(item => { if (item.rango) found.set(item.rango.id, item.rango.nombre_rango) })
  return [...found.entries()].sort((a, b) => a[1].localeCompare(b[1]))
})
const filteredApprovals = computed(() => approvals.value.filter(item => {
  const query = debouncedSearch.value
  const searchable = [
    item.usuario.nombre, item.usuario.apellido, `${item.usuario.nombre} ${item.usuario.apellido}`,
    item.usuario.email, item.usuario.numero_documento, item.rango?.nombre_rango,
    item.referente?.usuario?.nombre, item.referente?.usuario?.apellido, item.estado_validacion,
  ]
  const day = item.created_at?.slice(0, 10)
  return (!query || searchable.some(value => value?.toLocaleLowerCase().includes(query)))
    && (filters.status === 'todos' || item.estado_validacion === filters.status)
    && (filters.rank === 'todos' || String(item.rango?.id) === filters.rank)
    && (!filters.from || (day != null && day >= filters.from))
    && (!filters.to || (day != null && day <= filters.to))
}))
const lastPage = computed(() => Math.max(1, Math.ceil(filteredApprovals.value.length / pageSize)))
watch(lastPage, value => { if (page.value > value) page.value = value })
const visibleApprovals = computed(() => filteredApprovals.value.slice((page.value - 1) * pageSize, page.value * pageSize))
const statusOptions = [
  ['todos', 'Todos'], ['revision_admin', 'En revisión'], ['pendiente_activacion', 'Pendiente de activación'],
  ['activa', 'Activa'], ['suspendida', 'Suspendida'], ['rechazada', 'Rechazada'],
  ['bloqueada_riesgo', 'Bloqueada por riesgo'], ['retirada', 'Retirada'],
]
const cards = computed(() => [
  { label: 'En revisión', value: statistics.value?.en_revision },
  { label: 'Pendientes de activación', value: statistics.value?.pendiente_activacion },
  { label: 'Activas', value: statistics.value?.activas },
  { label: 'Suspendidas', value: statistics.value?.suspendidas },
])
const actionTitles: Record<Action, string> = {
  aprobar: 'Confirmar aprobación', rechazar: 'Rechazar solicitud',
  suspender: 'Suspender distribuidor', reactivar: 'Confirmar reactivación',
}
const requiresReason = computed(() => action.value === 'rechazar' || action.value === 'suspender')

const openDetail = (id: number) => {
  selectedId.value = id
  detailOpen.value = true
  void fetchApprovalDetail(id)
}
const openAction = (id: number, next: Action) => {
  clearMessages()
  detailOpen.value = false
  actionId.value = id
  action.value = next
  reason.value = ''
}
const closeAction = () => {
  if (mutatingApprovalId.value !== null) return
  action.value = null
  actionId.value = null
}
const submitAction = async () => {
  if (!action.value || actionId.value === null || (requiresReason.value && !reason.value.trim())) return
  const succeeded = await mutate(actionId.value, action.value, requiresReason.value ? reason.value.trim() : undefined)
  if (succeeded) {
    action.value = null
    actionId.value = null
  }
}
onMounted(() => { void refresh() })
</script>

<template>
  <div class="page-body admin-list-page approvals-page">
    <div class="admin-list-page__header">
      <div>
        <h1 class="admin-list-page__title">Aprobaciones de membresía</h1>
        <p class="admin-list-page__subtitle">Revisa solicitudes y estados de membresía.</p>
        <p class="updated">Última actualización: {{ lastUpdated ? formatDateTime(lastUpdated) : 'No disponible' }}</p>
      </div>
      <button type="button" class="admin-btn admin-btn--outline" :disabled="isLoading" @click="refresh">Actualizar</button>
    </div>

    <ApiErrorState v-if="errorMessage === 'No tienes permiso para ver las aprobaciones'" :message="errorMessage" @retry="refresh" />
    <template v-else>
      <section class="admin-kpi-grid" aria-label="Estadísticas de aprobaciones">
        <div v-for="card in cards" :key="card.label" class="admin-kpi-card">
          <span v-if="isLoading" class="kpi-skeleton" aria-label="Cargando" />
          <span v-else class="admin-kpi-card__value">{{ card.value ?? '—' }}</span>
          <span class="admin-kpi-card__label">{{ card.label }}</span>
        </div>
      </section>

      <div v-if="successMessage" class="admin-alert admin-alert--success" role="status">
        {{ successMessage }} <button class="admin-alert__close" @click="clearMessages">✕</button>
      </div>
      <ApiErrorState v-if="errorMessage && !action" :message="errorMessage" @retry="refresh" />

      <div v-if="!errorMessage || action" class="admin-surface-card approvals-card">
        <div class="admin-section-header"><div><h2 class="admin-section-title">Aprobaciones</h2><p class="admin-section-sub">{{ isLoading ? 'Cargando...' : `${filteredApprovals.length} resultados` }}</p></div></div>
        <div class="filters">
          <label>Buscar<input v-model="filters.search" type="search" placeholder="Nombre, correo o documento" /></label>
          <label>Estado<select v-model="filters.status"><option v-for="option in statusOptions" :key="option[0]" :value="option[0]">{{ option[1] }}</option></select></label>
          <label>Rango<select v-model="filters.rank"><option value="todos">Todos</option><option v-for="[id, name] in ranks" :key="id" :value="String(id)">{{ name }}</option></select></label>
          <label>Desde<input v-model="filters.from" type="date" :max="filters.to || undefined" /></label>
          <label>Hasta<input v-model="filters.to" type="date" :min="filters.from || undefined" /></label>
        </div>
        <ApprovalsTable :approvals="visibleApprovals" :loading="isLoading" :mutating-approval-id="mutatingApprovalId" @review="openDetail" @action="openAction" />
        <div class="admin-table-footer">
          <span class="admin-table-count">Página {{ page }} de {{ lastPage }} · {{ pageSize }} por página</span>
          <div class="admin-pagination">
            <button type="button" class="admin-page-btn" :disabled="page <= 1 || isLoading" @click="page--">Anterior</button>
            <button type="button" class="admin-page-btn" :disabled="page >= lastPage || isLoading" @click="page++">Siguiente</button>
          </div>
        </div>
      </div>
    </template>

    <ApprovalDetailDialog :open="detailOpen" :detail="approvalDetail" :loading="isDetailLoading" :error-message="detailErrorMessage"
      :mutating-approval-id="mutatingApprovalId" @close="detailOpen = false"
      @retry="selectedId !== null && fetchApprovalDetail(selectedId)" @action="openAction" />
    <AppModal :open="action !== null" :title="action ? actionTitles[action] : ''" size="sm" @close="closeAction">
      <p v-if="action === 'aprobar'">¿Confirmas la aprobación? La membresía quedará pendiente de activación.</p>
      <p v-else-if="action === 'reactivar'">¿Confirmas la reactivación de esta membresía?</p>
      <label v-if="requiresReason" class="reason-label">Motivo obligatorio
        <textarea v-model="reason" rows="4" maxlength="500" required placeholder="Escribe el motivo" />
      </label>
      <p v-if="errorMessage" class="action-error" role="alert">{{ errorMessage }}</p>
      <template #footer>
        <button type="button" class="admin-btn admin-btn--outline" :disabled="mutatingApprovalId !== null" @click="closeAction">Cancelar</button>
        <button type="button" class="confirm-button" :disabled="mutatingApprovalId !== null || (requiresReason && !reason.trim())" @click="submitAction">
          {{ mutatingApprovalId !== null ? 'Procesando...' : 'Confirmar' }}
        </button>
      </template>
    </AppModal>
  </div>
</template>

<style scoped>
.updated { color:#64748b; font-size:12px; margin:8px 0 0; }
.admin-kpi-card { display:flex; flex-direction:column; gap:8px; }
.kpi-skeleton { display:block; width:64px; height:30px; border-radius:6px; background:#e2e8f0; }
.filters { display:grid; grid-template-columns:2fr repeat(4,minmax(120px,1fr)); gap:12px; padding:16px; }
.filters label,.reason-label { display:flex; flex-direction:column; gap:6px; color:#475569; font-size:12px; font-weight:600; }
.filters input,.filters select,.reason-label textarea { box-sizing:border-box; width:100%; min-width:0; border:1px solid #cbd5e1; border-radius:8px; padding:9px; background:white; color:#172b40; font:inherit; }
.reason-label textarea { resize:vertical; }
.confirm-button { border:0; border-radius:8px; padding:9px 14px; background:#1768b8; color:white; cursor:pointer; font-weight:600; }
.confirm-button:disabled { opacity:.6; cursor:not-allowed; }
.action-error { color:#b91c1c; font-size:13px; }
@media (max-width:1000px) { .filters { grid-template-columns:repeat(2,minmax(0,1fr)); } }
@media (max-width:520px) { .filters { grid-template-columns:1fr; } .admin-table-footer { flex-wrap:wrap; gap:10px; } }
</style>
