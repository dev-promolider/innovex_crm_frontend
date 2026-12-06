<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import ApiErrorState from '@/components/shared/ApiErrorState.vue'
import { useRewardPostulationsApi } from '../composables/useRewardPostulationsApi'
import type { RewardApplication, RewardContest } from '../types'

const props = defineProps<{
  reward: RewardContest
}>()

const localErrorMessage = ref('')
const proposalSubmitted = ref(false)

const emit = defineEmits<{
  close: []
  updated: []
}>()

const {
  applications,
  isLoading,
  isUpdating,
  loadErrorMessage,
  actionErrorMessage,
  successMessage,
  pagination,
  fetchApplications,
  proposeAward,
  selectApplication,
  rejectApplication,
  confirmApplication,
  revokeApplication,
  deliverApplication,
} = useRewardPostulationsApi()

const isClosed = computed(() => {
  if (!props.reward.fecha_cierre_postulacion) return false
  const closesAt = new Date(props.reward.fecha_cierre_postulacion).getTime()
  return Number.isFinite(closesAt) && closesAt <= Date.now()
})

const canPropose = computed(() => (
  props.reward.criterio_seleccion !== 'manual'
  && isClosed.value
  && !proposalSubmitted.value
))

const statusLabel = (status: string) => ({
  postulado: 'Postulado',
  seleccionado: 'Seleccionado',
  lista_espera: 'Lista de espera',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
  revocado: 'Revocado',
  entregado: 'Entregado',
}[status] ?? status)

const formatDate = (value: string | null) => {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return '—'
  return new Intl.DateTimeFormat('es-PE', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date)
}

const applicantName = (application: RewardApplication) => {
  const name = [application.usuario?.nombre, application.usuario?.apellido]
    .filter(Boolean)
    .join(' ')
  return name || `Membresía ${application.membresia_id}`
}

const runApplicationAction = async (
  action: (id: number) => Promise<boolean>,
  application: RewardApplication,
  confirmation: string,
) => {
  if (!window.confirm(confirmation)) return
  if (await action(application.id)) {
    await fetchApplications(props.reward.id, pagination.value.current_page)
    emit('updated')
  }
}

const handleProposeAward = async () => {
  if (!canPropose.value || !window.confirm(`¿Proponer la adjudicación del premio "${props.reward.nombre}"?`)) {
    return
  }
  if (await proposeAward(props.reward.id)) {
    proposalSubmitted.value = true
    await fetchApplications(props.reward.id, 1)
    emit('updated')
  }
}

const handleRevoke = async (application: RewardApplication) => {
  const response = window.prompt(`Indica el motivo para revocar a ${applicantName(application)}:`)
  if (response === null) return
  const motivo = response.trim()
  if (!motivo) {
    localErrorMessage.value = 'El motivo de revocación es obligatorio.'
    return
  }
  if (motivo.length > 1000) {
    localErrorMessage.value = 'El motivo no puede superar los 1000 caracteres.'
    return
  }
  localErrorMessage.value = ''
  if (!window.confirm(`¿Revocar la adjudicación de ${applicantName(application)}?`)) return
  if (await revokeApplication(application.id, motivo)) {
    await fetchApplications(props.reward.id, pagination.value.current_page)
    emit('updated')
  }
}

const retry = () => fetchApplications(props.reward.id, pagination.value.current_page)

onMounted(() => {
  void fetchApplications(props.reward.id)
})
</script>

<template>
  <section class="postulations-panel">
    <header class="panel-header">
      <div>
        <h2>Postulaciones: {{ reward.nombre }}</h2>
        <p>
          Cierre: {{ formatDate(reward.fecha_cierre_postulacion) }}
          <span aria-hidden="true">·</span>
          {{ pagination.total }} postulantes
        </p>
      </div>
      <div class="header-actions">
        <button
          v-if="reward.criterio_seleccion !== 'manual'"
          class="action-button propose"
          type="button"
          :disabled="!canPropose || isUpdating"
          :title="!isClosed ? 'Disponible cuando cierre el plazo de postulación' : undefined"
          @click="handleProposeAward"
        >
          {{ isUpdating ? 'Procesando...' : 'Proponer adjudicación' }}
        </button>
        <button class="close-button" type="button" aria-label="Cerrar postulaciones" @click="emit('close')">✕</button>
      </div>
    </header>

    <p v-if="localErrorMessage" class="message error-message" role="alert">{{ localErrorMessage }}</p>
    <p v-if="actionErrorMessage" class="message error-message" role="alert">{{ actionErrorMessage }}</p>
    <p v-if="successMessage" class="message success-message" role="status">{{ successMessage }}</p>

    <div v-if="isLoading" class="panel-state" role="status">Cargando postulaciones...</div>
    <ApiErrorState
      v-else-if="loadErrorMessage"
      :message="loadErrorMessage"
      :retrying="isLoading"
      @retry="retry"
    />
    <div v-else-if="applications.length === 0" class="panel-state">
      Aún no hay postulaciones para este premio.
    </div>
    <div v-else class="table-wrap">
      <table class="data-table">
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Puntaje</th>
            <th>Posición</th>
            <th>Estado</th>
            <th>Acciones</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="application in applications" :key="application.id">
            <td>{{ applicantName(application) }}</td>
            <td>{{ application.puntaje_al_cierre ?? '—' }}</td>
            <td>{{ application.posicion ?? '—' }}</td>
            <td><span class="status-badge" :class="`status-${application.estado}`">{{ statusLabel(application.estado) }}</span></td>
            <td>
              <div class="row-actions">
                <button
                  v-if="application.estado === 'postulado' || application.estado === 'lista_espera'"
                  class="action-button approve"
                  type="button"
                  :disabled="isUpdating"
                  @click="runApplicationAction(selectApplication, application, `¿Seleccionar a ${applicantName(application)}?`)"
                >
                  Seleccionar
                </button>
                <button
                  v-if="application.estado === 'postulado' || application.estado === 'lista_espera' || application.estado === 'seleccionado'"
                  class="action-button danger"
                  type="button"
                  :disabled="isUpdating"
                  @click="runApplicationAction(rejectApplication, application, `¿Rechazar la postulación de ${applicantName(application)}?`)"
                >
                  Rechazar
                </button>
                <button
                  v-if="application.estado === 'seleccionado' && !application.fecha_confirmacion"
                  class="action-button approve"
                  type="button"
                  :disabled="isUpdating"
                  @click="runApplicationAction(confirmApplication, application, `¿Confirmar a ${applicantName(application)} como ganador?`)"
                >
                  Confirmar
                </button>
                <button
                  v-if="application.estado === 'seleccionado'"
                  class="action-button danger"
                  type="button"
                  :disabled="isUpdating"
                  @click="handleRevoke(application)"
                >
                  Revocar
                </button>
                <button
                  v-if="application.estado === 'seleccionado' && application.fecha_confirmacion"
                  class="action-button approve"
                  type="button"
                  :disabled="isUpdating"
                  @click="runApplicationAction(deliverApplication, application, `¿Confirmar la entrega del premio a ${applicantName(application)}?`)"
                >
                  Entregar
                </button>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>

    <footer v-if="pagination.last_page > 1" class="table-footer">
      <span>{{ pagination.total }} postulantes</span>
      <div class="pagination">
        <button type="button" :disabled="pagination.current_page <= 1 || isLoading" @click="fetchApplications(reward.id, pagination.current_page - 1)">Anterior</button>
        <span>{{ pagination.current_page }} de {{ pagination.last_page }}</span>
        <button type="button" :disabled="pagination.current_page >= pagination.last_page || isLoading" @click="fetchApplications(reward.id, pagination.current_page + 1)">Siguiente</button>
      </div>
    </footer>
  </section>
</template>

<style scoped>
.postulations-panel {
  display: flex;
  flex-direction: column;
  gap: 16px;
}

.panel-header,
.header-actions,
.row-actions,
.table-footer,
.pagination {
  display: flex;
  align-items: center;
  gap: 10px;
}

.panel-header,
.table-footer {
  justify-content: space-between;
}

.panel-header h2 {
  margin: 0;
  color: #162236;
  font-size: 18px;
}

.panel-header p,
.table-footer {
  margin: 5px 0 0;
  color: #64748b;
  font-size: 12px;
}

.close-button {
  border: 0;
  background: transparent;
  color: #64748b;
  cursor: pointer;
  font-size: 18px;
}

.panel-state {
  border-radius: 12px;
  padding: 28px;
  background: #f8fafc;
  color: #64748b;
  text-align: center;
}

.message {
  margin: 0;
  border-radius: 10px;
  padding: 12px;
  font-size: 13px;
}

.error-message {
  background: #fef2f2;
  color: #b91c1c;
}

.success-message {
  background: #f0fdf4;
  color: #166534;
}

.table-wrap {
  overflow-x: auto;
}

.data-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 13px;
}

.data-table thead tr {
  background: #162236;
  color: #fff;
}

.data-table th,
.data-table td {
  padding: 11px 12px;
  text-align: left;
  vertical-align: middle;
}

.data-table tbody tr {
  border-bottom: 1px solid #eef2f7;
}

.status-badge {
  display: inline-flex;
  border-radius: 999px;
  padding: 4px 10px;
  background: #eff6ff;
  color: #1d4ed8;
  font-size: 11px;
  font-weight: 700;
}

.status-seleccionado,
.status-entregado {
  background: #dcfce7;
  color: #166534;
}

.status-lista_espera {
  background: #fef3c7;
  color: #92400e;
}

.status-rechazado,
.status-revocado,
.status-cancelado {
  background: #fee2e2;
  color: #b91c1c;
}

.action-button,
.pagination button {
  min-height: 34px;
  border: 0;
  border-radius: 8px;
  padding: 0 10px;
  cursor: pointer;
  font-size: 12px;
  font-weight: 600;
}

.action-button {
  color: #fff;
}

.approve,
.propose {
  background: #166534;
}

.danger {
  background: #b91c1c;
}

.pagination button {
  border: 1px solid #d7deea;
  background: #fff;
  color: #334155;
}

.action-button:disabled,
.pagination button:disabled {
  cursor: not-allowed;
  opacity: 0.55;
}

@media (max-width: 700px) {
  .panel-header,
  .table-footer {
    align-items: flex-start;
    flex-direction: column;
  }

  .header-actions {
    width: 100%;
    justify-content: space-between;
  }
}
</style>
