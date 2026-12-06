<script setup lang="ts">
import axios from 'axios'
import { computed, onBeforeUnmount, reactive, shallowRef, watch } from 'vue'
import AppModal from '@/components/shared/AppModal.vue'
import PhoneInput from '@/components/shared/PhoneInput.vue'
import { useWorkspaceCurrency } from '@/composables/useWorkspaceCurrency'
import { getApiErrorMessage } from '@/utils/apiErrorMessage'
import { isValidPositiveDecimal, sanitizeDecimal, sanitizeDocument, sanitizeInteger, validateDocument, validatePhoneDigits } from '@/utils/fieldRules'
import { usePagoMovilApi, type PagoConfirmado, type PagoIniciado } from '../composables/usePagoMovilApi'
import type { MiDeuda } from '../types'
import { diasLabel, formatVencimiento } from '../utils'

interface CuotaToPay {
  id: number
  numero: number
  total_cuotas: number
  monto: number
  saldo: number
  moneda: string
  fecha_vencimiento: string
}

const MAX_INTENTOS = 3
const CODE_LENGTH = 6

const props = withDefaults(
  defineProps<{ open: boolean; cuota?: CuotaToPay | null; modo?: 'cuota' | 'deuda'; deuda?: MiDeuda | null }>(),
  { cuota: null, modo: 'cuota', deuda: null },
)
const emit = defineEmits<{ close: []; paid: [] }>()

type Step = 'datos' | 'codigo' | 'exito' | 'fallido'

const { formatCurrency } = useWorkspaceCurrency()
const {
  bancos, isLoadingBancos, bancosError, driver, modoPrueba, fetchBancos,
  iniciarPago, iniciarPagoDeuda, validarPagoDeuda, confirmarPago, consultarPago,
} = usePagoMovilApi()
const isSpidi = computed(() => driver.value === 'spidi')
const isDeuda = computed(() => props.modo === 'deuda')

const step = shallowRef<Step>('datos')
const OPERADORES = ['0412', '0414', '0416', '0424', '0426']
type MontoModo = 'entregado' | 'todo' | 'otro'

const form = reactive({ banco: '', cedulaTipo: 'V', cedula: '', telefono: '', telOperador: OPERADORES[0], telDigitos: '', monto: '' })
const montoModo = shallowRef<MontoModo>('todo')
const comprobanteUrl = shallowRef('')
const touched = reactive({ banco: false, cedula: false, telefono: false, monto: false })
const codigo = shallowRef('')
const submitting = shallowRef(false)
const errorMessage = shallowRef('')
const failedMessage = shallowRef('')
const notice = shallowRef('')
const iniciado = shallowRef<PagoIniciado | null>(null)
const confirmado = shallowRef<PagoConfirmado | null>(null)
const intentos = shallowRef(MAX_INTENTOS)
const now = shallowRef(Date.now())
const phoneKey = shallowRef(0)
let timer: ReturnType<typeof setInterval> | undefined

const stopTimer = () => {
  clearInterval(timer)
  timer = undefined
}

const hasExpiry = computed(() => Boolean(iniciado.value?.expira_en))
const secondsLeft = computed(() =>
  iniciado.value?.expira_en ? Math.max(0, Math.ceil((new Date(iniciado.value.expira_en).getTime() - now.value) / 1000)) : 0,
)
const countdown = computed(() => {
  const minutes = Math.floor(secondsLeft.value / 60)
  return `${minutes}:${String(secondsLeft.value % 60).padStart(2, '0')}`
})

const montoError = computed(() => {
  if (isDeuda.value) {
    if (!props.deuda) return ''
    if (props.deuda.deuda_total <= 0) return 'No tienes deuda por pagar'
    if (!isValidPositiveDecimal(form.monto) || Number(form.monto) < 0.01) return 'Ingresa un monto mayor a $0,01'
    if (Math.round(Number(form.monto) * 100) > Math.round(props.deuda.deuda_total * 100)) return `El máximo es ${formatCurrency(props.deuda.deuda_total, 'USD')} (tu deuda total)`
    return ''
  }
  if (!props.cuota) return ''
  if (!isValidPositiveDecimal(form.monto)) return 'Escribe un monto mayor a cero (máximo 2 decimales).'
  if (Number(form.monto) > props.cuota.saldo) return `El monto no puede superar el saldo de ${formatCurrency(props.cuota.saldo, 'USD')}.`
  return ''
})
const bancoError = computed(() => (form.banco ? '' : 'Elige tu banco.'))
const cedulaError = computed(() => {
  if (isDeuda.value) return /^\d{6,9}$/.test(form.cedula) ? '' : 'La cédula debe tener de 6 a 9 dígitos.'
  return validateDocument(form.cedula, 'cedula')
})
const telefonoNational = computed(() => form.telefono.replace(/^\+58/, ''))
const telefonoError = computed(() => {
  if (isDeuda.value) return /^\d{7}$/.test(form.telDigitos) ? '' : 'El teléfono debe tener 7 dígitos después del operador.'
  if (!form.telefono.startsWith('+58')) return 'Usa un teléfono venezolano (+58).'
  return validatePhoneDigits(telefonoNational.value, 'VE').replace('dígitos nacionales', 'dígitos después del +58')
})

const deudaTotal = computed(() => Math.max(0, props.deuda?.deuda_total ?? 0))
const entregadoMonto = computed(() => Math.min(Math.max(0, props.deuda?.deuda_pendiente ?? 0), deudaTotal.value))
const montoNumber = computed(() => (isValidPositiveDecimal(form.monto) ? Number(form.monto) : 0))
const quedaria = computed(() => (montoError.value ? null : Math.max(0, deudaTotal.value - montoNumber.value)))
const deudaFormErrors = computed(() => Boolean(montoError.value) || (!isSpidi.value && Boolean(bancoError.value || cedulaError.value || telefonoError.value)))
const payLabel = computed(() => (montoNumber.value > 0 ? `Pagar ${formatCurrency(montoNumber.value, 'USD')}` : 'Pagar'))

function selectMontoModo(modo: MontoModo) {
  montoModo.value = modo
  touched.monto = false
  if (modo === 'entregado') form.monto = entregadoMonto.value.toFixed(2)
  else if (modo === 'todo') form.monto = deudaTotal.value.toFixed(2)
  else form.monto = ''
}

const resetAll = () => {
  stopTimer()
  step.value = 'datos'
  form.banco = ''
  form.cedulaTipo = 'V'
  form.cedula = ''
  form.telefono = ''
  form.telOperador = OPERADORES[0]
  form.telDigitos = ''
  comprobanteUrl.value = ''
  if (isDeuda.value) selectMontoModo(entregadoMonto.value > 0 ? 'entregado' : 'todo')
  else form.monto = props.cuota ? String(props.cuota.saldo) : ''
  Object.assign(touched, { banco: false, cedula: false, telefono: false, monto: false })
  codigo.value = ''
  errorMessage.value = ''
  failedMessage.value = ''
  notice.value = ''
  iniciado.value = null
  confirmado.value = null
  intentos.value = MAX_INTENTOS
  phoneKey.value += 1
}

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) {
      stopTimer()
      return
    }
    resetAll()
    void fetchBancos()
  },
)

watch(secondsLeft, (seconds) => {
  if (step.value === 'codigo' && hasExpiry.value && seconds <= 0) {
    stopTimer()
    backToData('El código venció. Solicita uno nuevo para continuar con tu pago.')
  }
})

onBeforeUnmount(stopTimer)

function backToData(message = '') {
  stopTimer()
  step.value = 'datos'
  codigo.value = ''
  errorMessage.value = ''
  notice.value = message
}

const requestError = (error: unknown, fallback: string) => {
  if (axios.isAxiosError(error)) {
    if (error.response?.status === 429) return 'Hiciste demasiados intentos. Espera unos minutos antes de intentarlo otra vez.'
    if (error.response?.status === 404) return fallback
    if (error.response?.status === 503) {
      const message = (error.response.data as { message?: unknown } | undefined)?.message
      return typeof message === 'string' && message.trim()
        ? message
        : 'El método de pago no está disponible por ahora. Intenta más tarde.'
    }
  }
  return getApiErrorMessage(error, { forbiddenMessage: 'No tienes permiso para pagar esta cuota.' })
}

const submitDatos = async () => {
  if (submitting.value || (isDeuda.value ? !props.deuda : !props.cuota)) return
  Object.assign(touched, { banco: true, cedula: true, telefono: true, monto: true })
  const needsPayer = !isSpidi.value
  if ((needsPayer && (bancoError.value || cedulaError.value || telefonoError.value)) || montoError.value) return

  submitting.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    if (isDeuda.value) {
      await validarPagoDeuda(Number(form.monto))
      iniciado.value = await iniciarPagoDeuda({
        monto: Number(form.monto),
        ...(needsPayer ? { banco: form.banco, cedula: `${form.cedulaTipo}${form.cedula}`, telefono: `+58${(form.telOperador ?? '').slice(1)}${form.telDigitos}` } : {}),
      })
    } else if (props.cuota) {
      iniciado.value = await iniciarPago({
        cuota_id: props.cuota.id,
        banco_codigo: form.banco,
        cedula: `${form.cedulaTipo}${form.cedula}`,
        telefono: form.telefono,
        monto: Number(form.monto),
      })
    }
    if (iniciado.value?.payment_url) {
      window.location.href = iniciado.value.payment_url
      return
    }
    intentos.value = MAX_INTENTOS
    codigo.value = ''
    now.value = Date.now()
    step.value = 'codigo'
    stopTimer()
    timer = setInterval(() => { now.value = Date.now() }, 1000)
  } catch (error) {
    errorMessage.value = requestError(error, 'No pudimos iniciar el pago. Revisa los datos e inténtalo de nuevo.')
  } finally {
    submitting.value = false
  }
}

const submitSpidi = async () => {
  if (!props.cuota || submitting.value) return
  submitting.value = true
  errorMessage.value = ''
  notice.value = ''
  try {
    iniciado.value = await iniciarPago({ cuota_id: props.cuota.id, monto: props.cuota.saldo })
    if (iniciado.value.payment_url) {
      window.location.href = iniciado.value.payment_url
      return
    }
    errorMessage.value = 'No pudimos obtener el enlace de pago de SPIDI. Inténtalo de nuevo.'
  } catch (error) {
    errorMessage.value = requestError(error, 'No pudimos iniciar el pago. Inténtalo de nuevo.')
  } finally {
    submitting.value = false
  }
}

const resolveDeudaEstado = async (pagoId: number) => {
  let estado = ''
  let mensaje = ''
  try {
    const result = await consultarPago(pagoId)
    estado = (result.estado ?? '').toLowerCase()
    mensaje = result.mensaje ?? result.message ?? ''
    comprobanteUrl.value = result.spidi_transaction_url ?? ''
  } catch {
    estado = 'pendiente'
  }
  if (estado === 'pagado') {
    step.value = 'exito'
  } else if (estado === 'fallido' || estado === 'expirado') {
    failedMessage.value = mensaje || (estado === 'expirado' ? 'El pago expiró. Inténtalo de nuevo.' : 'No pudimos completar tu pago. Inténtalo de nuevo.')
    step.value = 'fallido'
  } else {
    errorMessage.value = 'Tu pago aún está pendiente de confirmación. Inténtalo de nuevo en unos segundos.'
  }
}

const submitCodigo = async () => {
  if (!iniciado.value || submitting.value) return
  if (codigo.value.length !== CODE_LENGTH) {
    errorMessage.value = `Escribe el código de ${CODE_LENGTH} dígitos.`
    return
  }

  submitting.value = true
  errorMessage.value = ''
  try {
    if (isDeuda.value) {
      await confirmarPago(iniciado.value.pago_id, codigo.value)
      stopTimer()
      await resolveDeudaEstado(iniciado.value.pago_id)
    } else {
      confirmado.value = await confirmarPago(iniciado.value.pago_id, codigo.value)
      stopTimer()
      step.value = 'exito'
    }
  } catch (error) {
    const tooMany = axios.isAxiosError(error) && error.response?.status === 429
    intentos.value = tooMany ? 0 : Math.max(0, intentos.value - 1)
    codigo.value = ''
    if (intentos.value <= 0) {
      backToData(tooMany
        ? 'Hiciste demasiados intentos. Espera unos minutos antes de intentarlo otra vez.'
        : 'Agotaste los intentos con este código. Inicia el pago de nuevo.')
    } else {
      errorMessage.value = requestError(error, 'No encontramos este pago. Inicia el proceso de nuevo.')
    }
  } finally {
    submitting.value = false
  }
}

const closeDialog = () => {
  if (submitting.value) return
  const wasPaid = step.value === 'exito'
  emit('close')
  if (wasPaid) emit('paid')
}

const title = computed(() => ({
  datos: isDeuda.value ? 'Pagar mi crédito' : 'Pagar cuota con pago móvil',
  codigo: 'Confirma tu pago',
  exito: isDeuda.value ? 'Pago registrado' : 'Pago confirmado',
  fallido: 'No se pudo completar el pago',
})[step.value])
const description = computed(() => {
  if (step.value !== 'datos') return ''
  if (isDeuda.value) return ''
  return props.cuota ? `Cuota ${props.cuota.numero} de ${props.cuota.total_cuotas}` : ''
})

const sanitizeCodigo = () => { codigo.value = sanitizeInteger(codigo.value, CODE_LENGTH) }
const sanitizeCedula = () => { form.cedula = sanitizeDocument(form.cedula, 'cedula') }
const sanitizeMonto = () => { form.monto = sanitizeDecimal(form.monto) }
const sanitizeTelDigitos = () => { form.telDigitos = sanitizeInteger(form.telDigitos, 7) }
const sanitizeCedulaDeuda = () => { form.cedula = sanitizeInteger(form.cedula, 9) }
const nuevaDeudaTotal = computed(() => Math.max(0, deudaTotal.value - (iniciado.value?.monto ?? montoNumber.value)))
</script>

<template>
  <AppModal :open="open" :title="title" :description="description" size="md" @close="closeDialog">
    <div v-if="step === 'datos' && !isDeuda && (cuota || deuda) && (isSpidi || driver === 'simulado')" class="pm-provider">
      <strong>{{ isSpidi ? 'Pago procesado por SPIDI' : 'Pago simulado' }}</strong>
      <span v-if="modoPrueba" class="pm-badge">Modo de prueba</span>
    </div>

    <div v-if="step === 'datos' && cuota && isSpidi" class="pm-form">
      <dl class="pm-summary">
        <div><dt>Vencimiento</dt><dd>{{ formatVencimiento(cuota.fecha_vencimiento) }}</dd></div>
        <div><dt>Monto de la cuota</dt><dd>{{ formatCurrency(cuota.monto, 'USD') }}</dd></div>
        <div><dt>Saldo pendiente</dt><dd><strong>{{ formatCurrency(cuota.saldo, 'USD') }}</strong></dd></div>
      </dl>
      <p v-if="errorMessage" class="pm-alert" role="alert">{{ errorMessage }}</p>
    </div>

    <form v-else-if="step === 'datos' && isDeuda && deuda" id="pm-datos" class="pm-form pd" novalidate @submit.prevent="submitDatos">
      <dl class="pd-summary">
        <div><dt>Deuda total</dt><dd><strong>{{ formatCurrency(deuda.deuda_total, 'USD') }}</strong></dd></div>
        <div><dt>Por pagar ahora</dt><dd><strong>{{ formatCurrency(deuda.deuda_pendiente, 'USD') }}</strong></dd></div>
        <div>
          <dt>Fecha límite</dt>
          <dd>
            <strong>{{ formatVencimiento(deuda.fecha_limite) }}</strong>
            <small v-if="deuda.fecha_limite && deuda.dias_restantes !== null">{{ diasLabel(deuda.dias_restantes) }}</small>
          </dd>
        </div>
      </dl>

      <p v-if="deudaTotal <= 0" class="pm-notice" role="status">No tienes deuda por pagar</p>
      <template v-else>
        <p v-if="driver === 'simulado'" class="pm-notice" role="status">Pago simulado: usa el código 123456</p>
        <p v-if="notice" class="pm-notice" role="status">{{ notice }}</p>

        <fieldset class="pd-options">
          <legend>¿Cuánto quieres pagar?</legend>
          <div class="pd-option-grid">
            <button type="button" class="pd-option" :class="{ 'pd-option--on': montoModo === 'entregado' }" :aria-pressed="montoModo === 'entregado'" :disabled="entregadoMonto <= 0" @click="selectMontoModo('entregado')">
              <span>Lo entregado</span><strong>{{ formatCurrency(entregadoMonto, 'USD') }}</strong>
            </button>
            <button type="button" class="pd-option" :class="{ 'pd-option--on': montoModo === 'todo' }" :aria-pressed="montoModo === 'todo'" @click="selectMontoModo('todo')">
              <span>Pagar todo</span><strong>{{ formatCurrency(deudaTotal, 'USD') }}</strong>
            </button>
            <button type="button" class="pd-option" :class="{ 'pd-option--on': montoModo === 'otro' }" :aria-pressed="montoModo === 'otro'" @click="selectMontoModo('otro')">
              <span>Otro monto</span><strong>…</strong>
            </button>
          </div>
        </fieldset>

        <div v-if="montoModo === 'otro'" class="pm-field">
          <label for="pd-monto">Monto a pagar (USD)</label>
          <div class="pd-money">
            <span aria-hidden="true">$</span>
            <input id="pd-monto" v-model="form.monto" type="text" inputmode="decimal" autocomplete="off" placeholder="0,00" :aria-invalid="touched.monto && !!montoError" aria-describedby="pd-monto-msg" @input="sanitizeMonto" @blur="touched.monto = true" />
          </div>
          <small id="pd-monto-msg" :class="touched.monto && montoError ? 'pm-error' : 'pd-hint'" :role="touched.monto && montoError ? 'alert' : undefined">
            <template v-if="touched.monto && montoError">{{ montoError }}</template>
            <template v-else-if="quedaria !== null && form.monto">Tu deuda quedaría en {{ formatCurrency(quedaria, 'USD') }}</template>
          </small>
        </div>
        <p v-else-if="quedaria !== null" class="pd-hint" role="status">Tu deuda quedaría en {{ formatCurrency(quedaria, 'USD') }}</p>

        <p v-if="isSpidi" class="pd-redirect">Serás redirigido a SPIDI para completar el pago móvil</p>
        <template v-else>
          <label class="pm-field">
            <span>Banco</span>
            <select v-model="form.banco" :disabled="isLoadingBancos" :aria-invalid="touched.banco && !!bancoError" @blur="touched.banco = true">
              <option value="" disabled>{{ isLoadingBancos ? 'Cargando bancos…' : 'Selecciona tu banco' }}</option>
              <option v-for="banco in bancos" :key="banco.codigo" :value="banco.codigo">{{ banco.codigo }} · {{ banco.nombre }}</option>
            </select>
            <small v-if="bancosError" class="pm-error">{{ bancosError }} <button type="button" class="pm-link" @click="fetchBancos">Reintentar</button></small>
            <small v-else-if="touched.banco && bancoError" class="pm-error" role="alert">{{ bancoError }}</small>
          </label>

          <div class="pm-field">
            <label for="pm-cedula">Cédula</label>
            <div class="pm-row">
              <select v-model="form.cedulaTipo" class="pm-doc-type" aria-label="Tipo de documento">
                <option value="V">V</option>
                <option value="E">E</option>
              </select>
              <input id="pm-cedula" v-model="form.cedula" type="text" inputmode="numeric" autocomplete="off" maxlength="9" placeholder="12345678" :aria-invalid="touched.cedula && !!cedulaError" @input="sanitizeCedulaDeuda" @blur="touched.cedula = true" />
            </div>
            <small v-if="touched.cedula && cedulaError" class="pm-error" role="alert">{{ cedulaError }}</small>
          </div>

          <div class="pm-field">
            <label for="pm-telefono">Teléfono del pago móvil</label>
            <div class="pm-row">
              <select v-model="form.telOperador" class="pm-doc-type pd-operator" aria-label="Operador">
                <option v-for="operador in OPERADORES" :key="operador" :value="operador">{{ operador }}</option>
              </select>
              <input id="pm-telefono" v-model="form.telDigitos" type="text" inputmode="numeric" autocomplete="tel-national" maxlength="7" placeholder="1234567" :aria-invalid="touched.telefono && !!telefonoError" @input="sanitizeTelDigitos" @blur="touched.telefono = true" />
            </div>
            <small v-if="touched.telefono && telefonoError" class="pm-error" role="alert">{{ telefonoError }}</small>
          </div>
        </template>
      </template>

      <p v-if="errorMessage" class="pm-alert" role="alert">
        {{ errorMessage }}
        <button type="button" class="pm-link" :disabled="submitting" @click="submitDatos">Reintentar</button>
      </p>
    </form>

    <form v-else-if="step === 'datos' && (cuota || deuda)" id="pm-datos" class="pm-form" novalidate @submit.prevent="submitDatos">
      <dl v-if="cuota" class="pm-summary">
        <div><dt>Vencimiento</dt><dd>{{ formatVencimiento(cuota.fecha_vencimiento) }}</dd></div>
        <div><dt>Monto de la cuota</dt><dd>{{ formatCurrency(cuota.monto, 'USD') }}</dd></div>
        <div><dt>Saldo pendiente</dt><dd><strong>{{ formatCurrency(cuota.saldo, 'USD') }}</strong></dd></div>
      </dl>

      <p v-if="driver === 'simulado'" class="pm-notice" role="status">Pago simulado: usa el código 123456</p>
      <p v-if="notice" class="pm-notice" role="status">{{ notice }}</p>

      <template v-if="!isSpidi">
      <label class="pm-field">
        <span>Banco</span>
        <select v-model="form.banco" :disabled="isLoadingBancos" :aria-invalid="touched.banco && !!bancoError" @blur="touched.banco = true">
          <option value="" disabled>{{ isLoadingBancos ? 'Cargando bancos…' : 'Selecciona tu banco' }}</option>
          <option v-for="banco in bancos" :key="banco.codigo" :value="banco.codigo">{{ banco.codigo }} · {{ banco.nombre }}</option>
        </select>
        <small v-if="bancosError" class="pm-error">{{ bancosError }} <button type="button" class="pm-link" @click="fetchBancos">Reintentar</button></small>
        <small v-else-if="touched.banco && bancoError" class="pm-error">{{ bancoError }}</small>
      </label>

      <div class="pm-field">
        <label for="pm-cedula">Cédula</label>
        <div class="pm-row">
          <select v-model="form.cedulaTipo" class="pm-doc-type" aria-label="Tipo de documento">
            <option value="V">V</option>
            <option value="E">E</option>
          </select>
          <input id="pm-cedula" v-model="form.cedula" type="text" inputmode="numeric" autocomplete="off" placeholder="12345678" @input="sanitizeCedula" @blur="touched.cedula = true" />
        </div>
        <small v-if="touched.cedula && cedulaError" class="pm-error">{{ cedulaError }}</small>
      </div>

      <div class="pm-field">
        <label for="pm-telefono">Teléfono del pago móvil</label>
        <PhoneInput :key="phoneKey" id="pm-telefono" v-model="form.telefono" default-country="VE" required :invalid="touched.telefono && !!telefonoError" @focusout="touched.telefono = true" />
        <small v-if="touched.telefono && telefonoError" class="pm-error">{{ telefonoError }}</small>
      </div>
      </template>

      <label class="pm-field">
        <span>Monto a pagar (USD)</span>
        <input v-model="form.monto" type="text" inputmode="decimal" autocomplete="off" @input="sanitizeMonto" @blur="touched.monto = true" />
        <small v-if="touched.monto && montoError" class="pm-error">{{ montoError }}</small>
      </label>

      <p v-if="errorMessage" class="pm-alert" role="alert">{{ errorMessage }}</p>
    </form>

    <form v-else-if="step === 'codigo'" id="pm-codigo" class="pm-form" novalidate @submit.prevent="submitCodigo">
      <p class="pm-lead">Te enviamos un código a tu celular.</p>
      <p class="pm-muted">Escribe los {{ CODE_LENGTH }} dígitos para confirmar el pago de <strong>{{ formatCurrency(iniciado?.monto ?? 0, 'USD') }}</strong>.</p>
      <label class="pm-field">
        <span>Código de {{ CODE_LENGTH }} dígitos</span>
        <input v-model="codigo" class="pm-code" type="text" inputmode="numeric" autocomplete="one-time-code" :maxlength="CODE_LENGTH" placeholder="••••••" autofocus @input="sanitizeCodigo" />
      </label>
      <div class="pm-meta">
        <span v-if="hasExpiry">El código vence en <strong>{{ countdown }}</strong></span>
        <span>Intentos restantes: <strong>{{ intentos }}</strong></span>
      </div>
      <p v-if="errorMessage" class="pm-alert" role="alert">{{ errorMessage }}</p>
    </form>

    <div v-else-if="step === 'exito' && isDeuda" class="pm-success" role="status">
      <div class="pm-check" aria-hidden="true">✓</div>
      <p class="pm-lead">Pago registrado</p>
      <dl class="pm-summary">
        <div><dt>Monto pagado</dt><dd><strong>{{ formatCurrency(iniciado?.monto ?? montoNumber, 'USD') }}</strong></dd></div>
        <div><dt>Nueva deuda total</dt><dd><strong>{{ formatCurrency(nuevaDeudaTotal, 'USD') }}</strong></dd></div>
      </dl>
      <a v-if="comprobanteUrl" class="pm-link" :href="comprobanteUrl" target="_blank" rel="noopener noreferrer">Ver comprobante</a>
    </div>

    <div v-else-if="step === 'exito'" class="pm-success" role="status">
      <div class="pm-check" aria-hidden="true">✓</div>
      <p class="pm-lead">¡Pago confirmado!</p>
      <dl class="pm-summary">
        <div><dt>Monto</dt><dd><strong>{{ formatCurrency(confirmado?.pago.monto ?? iniciado?.monto ?? 0, 'USD') }}</strong></dd></div>
        <div v-if="confirmado?.pago.referencia"><dt>Referencia</dt><dd>{{ confirmado.pago.referencia }}</dd></div>
        <div v-if="confirmado"><dt>Saldo de la cuota</dt><dd>{{ formatCurrency(confirmado.cuota.saldo, 'USD') }}</dd></div>
      </dl>
      <p v-if="confirmado && confirmado.puntos_ganados > 0" class="pm-points">🎉 Ganaste {{ confirmado.puntos_ganados }} puntos por este pago.</p>
    </div>

    <div v-else-if="step === 'fallido'" class="pm-form">
      <p class="pm-alert" role="alert">{{ failedMessage }}</p>
    </div>

    <template #footer>
      <template v-if="step === 'datos' && isDeuda">
        <button type="button" class="pm-btn" :disabled="submitting" @click="closeDialog">Cancelar</button>
        <button type="submit" form="pm-datos" class="pm-btn pm-btn--primary" :disabled="submitting || deudaFormErrors || (!isSpidi && isLoadingBancos)">{{ submitting ? 'Procesando…' : payLabel }}</button>
      </template>
      <template v-else-if="step === 'datos' && isSpidi">
        <button type="button" class="pm-btn" :disabled="submitting" @click="closeDialog">Cancelar</button>
        <button type="button" class="pm-btn pm-btn--primary" :disabled="submitting" @click="isDeuda ? submitDatos() : submitSpidi()">{{ submitting ? 'Redirigiendo…' : 'Pagar con SPIDI' }}</button>
      </template>
      <template v-else-if="step === 'datos'">
        <button type="button" class="pm-btn" :disabled="submitting" @click="closeDialog">Cancelar</button>
        <button type="submit" form="pm-datos" class="pm-btn pm-btn--primary" :disabled="submitting || isLoadingBancos">{{ submitting ? 'Enviando código…' : 'Pagar' }}</button>
      </template>
      <template v-else-if="step === 'codigo'">
        <button type="button" class="pm-btn" :disabled="submitting" @click="backToData()">Volver</button>
        <button type="submit" form="pm-codigo" class="pm-btn pm-btn--primary" :disabled="submitting || codigo.length !== CODE_LENGTH">{{ submitting ? 'Confirmando…' : 'Confirmar pago' }}</button>
      </template>
      <template v-else-if="step === 'fallido'">
        <button type="button" class="pm-btn" @click="closeDialog">Cerrar</button>
        <button type="button" class="pm-btn pm-btn--primary" @click="backToData()">Reintentar</button>
      </template>
      <button v-else type="button" class="pm-btn pm-btn--primary" @click="closeDialog">Cerrar</button>
    </template>
  </AppModal>
</template>

<style scoped>
.pm-provider { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-bottom: 14px; padding: 10px 12px; border: 1px solid #dbe3ef; border-radius: 10px; color: #172033; font-size: 14px; }
.pm-badge { padding: 3px 10px; border-radius: 999px; background: #fef3c7; color: #92400e; font-size: 12px; font-weight: 700; }
.pm-form { display: flex; flex-direction: column; gap: 14px; }
.pm-summary { display: grid; gap: 6px; margin: 0; padding: 12px; border: 1px solid #dbe3ef; border-radius: 10px; background: #f8fafc; font-size: 13px; }
.pm-summary div { display: flex; justify-content: space-between; gap: 12px; }
.pm-summary dt { color: #64748b; }
.pm-summary dd { margin: 0; }
.pm-field { display: flex; flex-direction: column; gap: 5px; color: #475569; font-size: 12px; font-weight: 600; }
.pm-field input, .pm-field select { width: 100%; box-sizing: border-box; padding: 9px 10px; border: 1px solid #dbe3ef; border-radius: 7px; background: white; color: #172033; font: inherit; font-weight: 400; }
.pm-row { display: flex; gap: 8px; }
.pm-doc-type { width: 70px !important; flex: none; }
.pm-code { text-align: center; font-size: 22px !important; letter-spacing: .4em; }
.pm-error { color: #b91c1c; font-weight: 400; }
.pm-link { border: 0; background: none; color: #1768b8; text-decoration: underline; cursor: pointer; font: inherit; }
.pm-alert { margin: 0; padding: 10px 12px; border: 1px solid #fecaca; border-radius: 8px; background: #fef2f2; color: #b91c1c; font-size: 13px; }
.pm-notice { margin: 0; padding: 10px 12px; border: 1px solid #fde68a; border-radius: 8px; background: #fffbeb; color: #92400e; font-size: 13px; }
.pm-lead { margin: 0; font-size: 16px; font-weight: 700; color: #172033; }
.pm-muted { margin: 0; color: #64748b; font-size: 13px; }
.pm-meta { display: flex; justify-content: space-between; gap: 12px; color: #64748b; font-size: 13px; }
.pm-success { display: flex; flex-direction: column; align-items: center; gap: 12px; text-align: center; }
.pm-success .pm-summary { width: 100%; box-sizing: border-box; }
.pm-check { display: grid; place-items: center; width: 52px; height: 52px; border-radius: 50%; background: #dcfce7; color: #166534; font-size: 28px; font-weight: 700; }
.pm-points { margin: 0; color: #166534; font-weight: 600; }
.pm-btn { height: 40px; padding: 0 16px; border: 1px solid #dbe3ef; border-radius: 8px; background: white; color: #1a1a1a; font-weight: 600; cursor: pointer; }
.pm-btn--primary { border-color: #1768b8; background: #1768b8; color: white; }
.pm-btn:disabled { opacity: .6; cursor: not-allowed; }
.pd-summary { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 0; }
.pd-summary div { display: flex; flex-direction: column; gap: 2px; padding: 10px 12px; border: 1px solid #dbe3ef; border-radius: 10px; background: #f8fafc; }
.pd-summary dt { color: #64748b; font-size: 12px; }
.pd-summary dd { display: flex; flex-direction: column; margin: 0; font-size: 15px; }
.pd-summary small { color: #64748b; font-size: 12px; }
.pd-options { margin: 0; padding: 0; border: 0; min-width: 0; }
.pd-options legend { margin-bottom: 6px; padding: 0; color: #475569; font-size: 12px; font-weight: 600; }
.pd-option-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.pd-option { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; padding: 10px 12px; border: 1px solid #dbe3ef; border-radius: 10px; background: white; color: #172033; font: inherit; text-align: left; cursor: pointer; }
.pd-option span { color: #64748b; font-size: 12px; }
.pd-option strong { font-size: 15px; }
.pd-option--on { border-color: #1768b8; background: #eff6ff; box-shadow: 0 0 0 1px #1768b8; }
.pd-option:disabled { opacity: .5; cursor: not-allowed; }
.pd-money { display: flex; align-items: center; border: 1px solid #dbe3ef; border-radius: 7px; background: white; }
.pd-money span { padding-left: 10px; color: #64748b; font-weight: 600; }
.pd-money input { border: 0 !important; background: transparent !important; outline: none; }
.pd-money:focus-within { border-color: #1768b8; box-shadow: 0 0 0 2px #bfdbfe; }
.pd-hint { margin: 0; color: #166534; font-size: 13px; font-weight: 600; }
.pd-redirect { margin: 0; padding: 10px 12px; border-radius: 8px; background: #eff6ff; color: #1e40af; font-size: 13px; }
.pd-operator { width: 96px !important; }
.pd :is(button, select, input, a):focus-visible, .pm-link:focus-visible, .pm-btn:focus-visible { outline: 2px solid #1768b8; outline-offset: 2px; }
@media (max-width: 600px) {
  .pd-summary, .pd-option-grid { grid-template-columns: 1fr; }
}
</style>
