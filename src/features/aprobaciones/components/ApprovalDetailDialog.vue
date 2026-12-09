<script setup lang="ts">
import { computed } from 'vue'
import ApiErrorState from '@/components/shared/ApiErrorState.vue'
import AppModal from '@/components/shared/AppModal.vue'
import { formatDateTime } from '@/utils/formatters'
import type { ApprovalDetail } from '../types'

const props = defineProps<{
  open: boolean
  detail: ApprovalDetail | null
  loading: boolean
  errorMessage: string
  mutatingApprovalId: number | null
}>()
const emit = defineEmits<{
  close: []
  retry: []
  action: [id: number, action: 'aprobar' | 'rechazar' | 'suspender' | 'reactivar']
}>()
const fullName = computed(() => props.detail
  ? `${props.detail.usuario.nombre} ${props.detail.usuario.apellido}`.trim()
  : 'Detalle de solicitud')
const date = (value: string | null | undefined) => value ? formatDateTime(value) : 'No disponible'
</script>

<template>
  <AppModal :open="open" :title="fullName" size="xl" description="Datos y evidencia de la solicitud." @close="emit('close')">
    <div v-if="loading" class="detail-skeleton" aria-label="Cargando detalle" aria-busy="true">
      <span v-for="n in 5" :key="n" />
    </div>
    <ApiErrorState v-else-if="errorMessage" :message="errorMessage" @retry="emit('retry')" />
    <div v-else-if="detail" class="detail-grid">
      <section>
        <h3>Solicitante</h3>
        <p><strong>Correo:</strong> {{ detail.usuario.email }}</p>
        <p><strong>Teléfono:</strong> {{ detail.usuario.telefono || 'No disponible' }}</p>
        <p><strong>Dirección:</strong> {{ detail.usuario.direccion || 'No disponible' }}</p>
        <p><strong>Documento:</strong> {{ detail.usuario.tipo_documento }} {{ detail.usuario.numero_documento }}</p>
        <p><strong>Fecha de ingreso:</strong> {{ date(detail.created_at) }}</p>
      </section>
      <section>
        <h3>Membresía</h3>
        <p><strong>Estado:</strong> {{ detail.estado_validacion }}</p>
        <p><strong>Rango:</strong> {{ detail.rango_propuesto?.nombre_rango || 'Sin rango' }}</p>
        <p><strong>Patrocinador:</strong> {{ detail.patrocinador_propuesto ? `${detail.patrocinador_propuesto.nombre} ${detail.patrocinador_propuesto.apellido}` : 'Sin patrocinador' }}</p>
        <p v-if="detail.motivo_rechazo"><strong>Motivo:</strong> {{ detail.motivo_rechazo }}</p>
      </section>
      <section>
        <h3>Documento de identidad</h3>
        <template v-if="detail.documentos_disponibles && detail.documentos.length">
          <a v-for="(documento, index) in detail.documentos" :key="index" :href="documento.url" target="_blank" rel="noopener noreferrer">{{ documento.nombre || 'Ampliar documento' }}</a>
        </template>
        <p v-else>Imagen del documento no disponible en el backend.</p>
      </section>
      <section>
        <h3>Evidencia biométrica</h3>
        <p><strong>Estado:</strong> {{ detail.evidencia_biometrica.estado === 'registrada' ? 'Registrada' : 'No registrada' }}</p>
        <p><strong>Tipo:</strong> {{ detail.validacion_global.biometria_activa?.tipo_biometria || 'No disponible' }}</p>
        <p><strong>Fecha:</strong> {{ date(detail.evidencia_biometrica.fecha) }}</p>
        <p><strong>Proveedor:</strong> {{ detail.evidencia_biometrica.proveedor || 'No disponible' }}</p>
      </section>
      <section>
        <h3>Riesgo de dispositivos</h3>
        <p><strong>Total:</strong> {{ detail.riesgo_dispositivos.total_dispositivos }}</p>
        <p><strong>Confiables:</strong> {{ detail.riesgo_dispositivos.dispositivos_confiables }}</p>
        <p><strong>Bloqueados:</strong> {{ detail.riesgo_dispositivos.dispositivos_bloqueados }}</p>
        <ul><li v-for="device in detail.riesgo_dispositivos.historial.slice(0, 3)" :key="device.id">{{ device.nombre_dispositivo || 'Dispositivo sin nombre' }} · {{ device.plataforma || 'Sin plataforma' }} · {{ device.estado || 'Sin estado' }}</li></ul>
      </section>
      <section>
        <h3>Infracciones</h3>
        <p><strong>Total:</strong> {{ detail.infracciones_workspace.total }}</p>
        <p><strong>Alto riesgo:</strong> {{ detail.infracciones_workspace.alto_riesgo }}</p>
        <ul><li v-for="item in detail.infracciones_workspace.items.slice(0, 3)" :key="item.id">{{ item.gravedad }} · {{ item.tipo }} · {{ item.descripcion }}</li></ul>
      </section>
      <section class="history">
        <h3>Historial de estados</h3>
        <p v-if="!detail.historial_estados.length">Sin cambios de estado registrados.</p>
        <ul v-else>
          <li v-for="entry in detail.historial_estados" :key="entry.id">
            <strong>{{ entry.estado_anterior || 'Inicio' }} → {{ entry.estado_nuevo }}</strong>
            <span>{{ date(entry.created_at) }} · {{ entry.usuario_id ? `Usuario #${entry.usuario_id}` : 'Actor no disponible' }}</span>
            <span v-if="entry.motivo">{{ entry.motivo }}</span>
          </li>
        </ul>
      </section>
      <section class="history">
        <h3>Acciones</h3>
        <div class="detail-actions">
          <template v-if="detail.estado_validacion === 'revision_admin'">
            <button type="button" :disabled="mutatingApprovalId !== null" @click="emit('action', detail.id, 'aprobar')">Aprobar</button>
            <button type="button" :disabled="mutatingApprovalId !== null" @click="emit('action', detail.id, 'rechazar')">Rechazar</button>
          </template>
          <button v-else-if="detail.estado_validacion === 'activa'" type="button" :disabled="mutatingApprovalId !== null" @click="emit('action', detail.id, 'suspender')">Suspender</button>
          <button v-else-if="detail.estado_validacion === 'suspendida'" type="button" :disabled="mutatingApprovalId !== null" @click="emit('action', detail.id, 'reactivar')">Reactivar</button>
          <span v-else>No hay acciones disponibles para este estado.</span>
        </div>
      </section>
    </div>
    <template #footer><button type="button" class="close-button" @click="emit('close')">Cerrar</button></template>
  </AppModal>
</template>

<style scoped>
.detail-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
section { padding:16px; border:1px solid #e2e8f0; border-radius:12px; background:#f8fafc; min-width:0; }
h3 { margin:0 0 12px; color:#172b40; font-size:15px; }
p, li, .detail-actions { color:#475569; font-size:13px; line-height:1.5; overflow-wrap:anywhere; }
p { margin:6px 0; } .history { grid-column:1 / -1; } ul { margin:0; padding-left:20px; } li { margin:10px 0; } li span { display:block; }
.detail-actions { display:flex; flex-wrap:wrap; gap:8px; }
button { padding:8px 12px; border:1px solid #cbd5e1; border-radius:8px; background:#fff; cursor:pointer; }
button:disabled { opacity:.6; cursor:not-allowed; }
.detail-skeleton { display:grid; gap:12px; } .detail-skeleton span { height:54px; border-radius:8px; background:#e2e8f0; }
@media (max-width:640px) { .detail-grid { grid-template-columns:1fr; } .history { grid-column:auto; } }
</style>
