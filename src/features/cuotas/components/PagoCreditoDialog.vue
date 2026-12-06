<script setup lang="ts">
import axios from 'axios'
import { computed, nextTick, onBeforeUnmount, shallowRef, watch } from 'vue'
import AppModal from '@/components/shared/AppModal.vue'
import { useWorkspaceCurrency } from '@/composables/useWorkspaceCurrency'
import { getPaymentErrorMessage } from '@/utils/apiErrorMessage'
import { isValidPositiveDecimal, sanitizeDecimal, sanitizeInteger } from '@/utils/fieldRules'
import { usePagoMovilApi } from '../composables/usePagoMovilApi'
import type { MiDeuda } from '../types'
import type { IntentoCredito } from '../typesPagoCredito'

const props = defineProps<{ open: boolean; deuda: MiDeuda | null; intento: IntentoCredito | null; storageKey: string; storageError: string }>()
const emit = defineEmits<{ close: []; cambio: [intento: IntentoCredito]; iniciado: []; paid: [] }>()
const { formatCurrency } = useWorkspaceCurrency()
const { iniciarPagoCreditoWeb, confirmarPago, consultarPago } = usePagoMovilApi()
type Paso = 'datos' | 'codigo' | 'espera' | 'pagado' | 'fallido' | 'expirado'
const paso = shallowRef<Paso>('datos')
const monto = shallowRef('')
const codigo = shallowRef('')
const actual = shallowRef<IntentoCredito | null>(null)
const ocupado = shallowRef(false)
const error = shallowRef('')
const agotado = shallowRef(false)
const inicioIncierto = shallowRef(false)
let timer: ReturnType<typeof setTimeout> | undefined
let generation = 0
let deadline = 0
const detener = () => { generation++; clearTimeout(timer) }
const montoValido = computed(() => isValidPositiveDecimal(monto.value) && Number(monto.value) >= 0.01 && Number(monto.value) <= (props.deuda?.deuda_total ?? 0))
const titulo = computed(() => ({ datos: 'Pagar mi crédito', codigo: 'Confirma tu pago', espera: 'Consultando tu pago', pagado: 'Pago confirmado', fallido: 'Pago fallido', expirado: 'Pago expirado' })[paso.value])
const estado = (value: string): IntentoCredito['estado'] => {
  const normal = value.toLowerCase()
  if (['confirmado', 'pagado', 'pagada', 'aprobado', 'completado', 'exitoso'].includes(normal)) return 'pagado'
  if (normal === 'expirado') return 'expirado'
  if (['fallido', 'rechazado', 'cancelado', 'error'].includes(normal)) return 'fallido'
  return 'pendiente'
}

async function consultar(token: number) {
  if (!actual.value || token !== generation) return
  const restante = deadline - Date.now()
  if (restante <= 0) {
    agotado.value = true
    error.value = 'Se agotó el tiempo de espera. Consulta el estado antes de iniciar otro pago.'
    return
  }
  try {
    const data = await consultarPago(actual.value.id, Math.min(10000, restante))
    if (token !== generation || !actual.value) return
    const siguiente: IntentoCredito = {
      ...actual.value,
      monto: data.monto ?? actual.value.monto,
      estado: estado(data.estado),
      referencia: data.referencia ?? actual.value.referencia,
      comprobante: data.spidi_transaction_url ?? actual.value.comprobante,
      paymentUrl: data.payment_url ?? actual.value.paymentUrl,
    }
    actual.value = siguiente
    emit('cambio', siguiente)
    if (siguiente.estado !== 'pendiente') {
      paso.value = siguiente.estado
      error.value = data.motivo_fallo || ''
      if (siguiente.estado === 'pagado') emit('paid')
      return
    }
    error.value = ''
  } catch (e) {
    if (token !== generation) return
    error.value = `${getPaymentErrorMessage(e)} Seguiremos consultando el estado.`
  }
  if (token !== generation) return
  const espera = Math.min(3000, Math.max(0, deadline - Date.now()))
  timer = setTimeout(() => { void consultar(token) }, espera)
}

function comenzarConsulta() {
  detener()
  paso.value = 'espera'
  agotado.value = false
  error.value = ''
  deadline = Date.now() + 120000
  void consultar(generation)
}

watch(() => props.open, open => {
  detener()
  if (!open) return
  error.value = ''
  agotado.value = false
  actual.value = props.intento
  if (actual.value) {
    comenzarConsulta()
  } else {
    paso.value = 'datos'
    monto.value = String(props.deuda?.deuda_pendiente || props.deuda?.deuda_total || '')
  }
})
onBeforeUnmount(detener)

async function iniciar() {
  if (ocupado.value || inicioIncierto.value || !montoValido.value) return
  try {
    if (localStorage.getItem(`${props.storageKey}:iniciando`)) {
      inicioIncierto.value = true
      error.value = 'Hay un intento cuyo resultado se desconoce. Contacta a soporte antes de iniciar otro pago.'
      return
    }
    localStorage.setItem(`${props.storageKey}:iniciando`, '1')
  } catch (e) {
    console.error('No se pudo guardar el estado del inicio del pago', e)
    error.value = 'No se puede guardar el estado del pago en este dispositivo. Habilita el almacenamiento antes de continuar.'
    return
  }
  ocupado.value = true
  error.value = ''
  try {
    const pago = await iniciarPagoCreditoWeb(Number(monto.value))
    if (!Number.isInteger(pago.pago_id) || pago.pago_id <= 0) {
      inicioIncierto.value = true
      error.value = 'No se recibió el identificador del pago. Contacta a soporte antes de iniciar otro pago.'
      return
    }
    actual.value = { id: pago.pago_id, fecha: new Date().toISOString(), monto: pago.monto, estado: 'pendiente', referencia: null, comprobante: null, paymentUrl: pago.payment_url ?? null, necesitaCodigo: !pago.payment_url }
    emit('cambio', actual.value)
    emit('iniciado')
    if (pago.payment_url) comenzarConsulta()
    else paso.value = 'codigo'
  } catch (e) {
    error.value = getPaymentErrorMessage(e)
    if (!axios.isAxiosError(e) || !e.response || e.response.status === 408 || e.response.status >= 500) {
      inicioIncierto.value = true
      error.value += ' No inicies otro pago hasta consultar con soporte si se creó un intento.'
    } else {
      try {
        localStorage.removeItem(`${props.storageKey}:iniciando`)
      } catch (storageError) {
        console.error('No se pudo actualizar el estado del inicio del pago', storageError)
        inicioIncierto.value = true
        error.value += ' No se pudo actualizar el estado local; contacta a soporte antes de iniciar otro pago.'
      }
    }
  } finally {
    ocupado.value = false
  }
}

async function confirmar() {
  if (!actual.value || ocupado.value || codigo.value.length !== 6) return
  ocupado.value = true
  error.value = ''
  actual.value = { ...actual.value, necesitaCodigo: false }
  emit('cambio', actual.value)
  await nextTick()
  if (props.storageError) {
    error.value = 'No se pudo guardar el estado del pago. Contacta a soporte antes de confirmar.'
    ocupado.value = false
    return
  }
  try {
    await confirmarPago(actual.value.id, codigo.value)
  } catch (e) {
    error.value = `${getPaymentErrorMessage(e)} Consultaremos el estado; no vuelvas a confirmar.`
  } finally {
    codigo.value = ''
    ocupado.value = false
    const mensaje = error.value
    comenzarConsulta()
    if (mensaje) error.value = mensaje
  }
}
function cerrar() { if (!ocupado.value) emit('close') }
</script>

<template>
  <AppModal :open="open" :title="titulo" @close="cerrar">
    <form v-if="paso === 'datos'" id="credito-iniciar" class="pc" @submit.prevent="iniciar">
      <p>Deuda total: <strong>{{ formatCurrency(deuda?.deuda_total, 'USD') }}</strong></p>
      <label>Monto a pagar (USD)
        <input v-model="monto" inputmode="decimal" autocomplete="off" @input="monto = sanitizeDecimal(monto)" />
      </label>
      <small v-if="!montoValido">Ingresa un monto de al menos $0,01 que no supere tu deuda total.</small>
      <p>El pago se procesa con la pasarela configurada. No ingreses claves ni códigos en esta pantalla.</p>
    </form>
    <form v-else-if="paso === 'codigo'" id="credito-confirmar" class="pc" @submit.prevent="confirmar">
      <p>Ingresa el código recibido para confirmar el pago de {{ formatCurrency(actual?.monto, 'USD') }}. La confirmación se envía una sola vez.</p>
      <label>Código de 6 dígitos<input v-model="codigo" inputmode="numeric" autocomplete="one-time-code" maxlength="6" @input="codigo = sanitizeInteger(codigo, 6)" /></label>
    </form>
    <div v-else-if="paso === 'espera'" class="pc" role="status">
      <p><strong>Pago en proceso</strong></p>
      <p v-if="actual?.monto != null">Monto: {{ formatCurrency(actual.monto, 'USD') }}</p>
      <p v-if="!agotado">Consultando el estado cada 3 segundos, hasta 2 minutos.</p>
      <a v-if="actual?.paymentUrl" :href="actual.paymentUrl" target="_blank" rel="noopener noreferrer">Abrir la pasarela para completar el pago</a>
      <button v-if="actual?.necesitaCodigo" type="button" class="btn" @click="detener(); paso = 'codigo'">Ingresar código de confirmación</button>
    </div>
    <div v-else class="pc resultado" role="status">
      <span class="icono" :class="paso">{{ paso === 'pagado' ? '✓' : paso === 'expirado' ? '⌛' : '!' }}</span>
      <strong>{{ titulo }}</strong>
      <p v-if="actual?.monto != null">Monto: {{ formatCurrency(actual.monto, 'USD') }}</p>
      <p>Referencia: {{ actual?.referencia || 'No disponible' }}</p>
      <a v-if="actual?.comprobante" :href="actual.comprobante" target="_blank" rel="noopener noreferrer">Descargar o ver comprobante</a>
      <p v-else>Comprobante no disponible.</p>
      <p v-if="paso === 'fallido'">Consulta con tu banco o soporte antes de iniciar otro pago.</p>
      <p v-if="paso === 'expirado'">Puedes iniciar un nuevo pago.</p>
    </div>
    <p v-if="error" class="alert" role="alert">{{ error }}</p>
    <template #footer>
      <button type="button" class="btn" :disabled="ocupado" @click="cerrar">Volver</button>
      <button v-if="paso === 'datos'" type="submit" form="credito-iniciar" class="btn primary" :disabled="ocupado || !montoValido || inicioIncierto">{{ ocupado ? 'Iniciando…' : 'Iniciar pago' }}</button>
      <button v-else-if="paso === 'codigo'" type="submit" form="credito-confirmar" class="btn primary" :disabled="ocupado || codigo.length !== 6">{{ ocupado ? 'Confirmando…' : 'Confirmar pago' }}</button>
      <button v-else-if="paso === 'espera' && agotado" type="button" class="btn primary" @click="comenzarConsulta">Consultar estado</button>
    </template>
  </AppModal>
</template>

<style scoped>
.pc { display:flex; flex-direction:column; gap:12px; color:#334155; font-size:14px; } .pc p { margin:0; } .pc label { display:flex; flex-direction:column; gap:6px; font-weight:600; } .pc input { padding:10px; border:1px solid #cbd5e1; border-radius:8px; font:inherit; } .pc small { color:#b91c1c; } .pc a { color:#1768b8; overflow-wrap:anywhere; } .resultado { align-items:center; text-align:center; } .icono { display:grid; place-items:center; width:52px; height:52px; border-radius:50%; font-size:28px; background:#fee2e2; color:#b91c1c; } .icono.pagado { background:#dcfce7; color:#166534; } .icono.expirado { background:#fef3c7; color:#92400e; }
.alert { padding:10px; border-radius:8px; background:#fef2f2; color:#b91c1c; font-size:13px; } .btn { padding:10px 16px; border:1px solid #dbe3ef; border-radius:8px; background:white; cursor:pointer; font-weight:600; } .primary { color:white; background:#1768b8; border-color:#1768b8; } .btn:disabled { opacity:.5; cursor:not-allowed; }
</style>
