import { shallowRef } from 'vue'
import apiClient from '@/app/apiClient'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'
import { getApiErrorMessage } from '@/utils/apiErrorMessage'
import type { EstadoCuota } from '../types'

export interface BancoPago {
  codigo: string
  nombre: string
}

export interface IniciarPagoPayload {
  cuota_id: number
  banco_codigo?: string
  cedula?: string
  telefono?: string
  monto: number
}

export interface IniciarPagoDeudaPayload {
  monto: number
  banco?: string
  cedula?: string
  telefono?: string
}

export interface PagoIniciado {
  pago_id: number
  estado?: string
  expira_en?: string
  monto: number
  moneda?: string
  payment_url?: string | null
}

export interface PagoEstado {
  id?: number
  pago_id?: number
  estado: string
  monto?: number
  moneda?: string
  referencia?: string | null
  motivo_fallo?: string | null
  payment_url?: string | null
  mensaje?: string | null
  message?: string | null
  spidi_transaction_url?: string | null
}

export interface PagoConfirmado {
  pago: { id?: number; referencia?: string | null; monto?: number; moneda?: string }
  cuota: { id: number; estado: EstadoCuota; saldo: number }
  puntos_ganados: number
}

export function usePagoMovilApi() {
  const { authHeaders } = useAuthenticatedSession()

  const bancos = shallowRef<BancoPago[]>([])
  const isLoadingBancos = shallowRef(false)
  const bancosError = shallowRef('')
  const driver = shallowRef<string | null>(null)
  const modoPrueba = shallowRef(false)

  const fetchBancos = async () => {
    if (bancos.value.length) return
    isLoadingBancos.value = true
    bancosError.value = ''
    try {
      const { data } = await apiClient.get<{ data: BancoPago[]; driver?: string | null; modo_prueba?: boolean }>('/bancos-pago', { headers: authHeaders() })
      bancos.value = data.data
      driver.value = data.driver ?? null
      modoPrueba.value = data.modo_prueba === true
    } catch (error) {
      bancosError.value = getApiErrorMessage(error)
    } finally {
      isLoadingBancos.value = false
    }
  }

  const iniciarPago = (payload: IniciarPagoPayload) =>
    apiClient.post<{ data: PagoIniciado }>('/pagos/iniciar', payload, { headers: authHeaders() })
      .then(({ data }) => data.data)

  const validarPagoDeuda = (monto: number) =>
    apiClient.post('/workspace/mobile/mi-deuda/pagos/validar', { monto }, { headers: authHeaders() })

  const iniciarPagoDeuda = (payload: IniciarPagoDeudaPayload) =>
    apiClient.post<{ data?: PagoIniciado } & Partial<PagoIniciado>>('/workspace/mobile/mi-deuda/pagos/link', payload, { headers: authHeaders() })
      .then(({ data }) => (data.data ?? data) as PagoIniciado)

  const iniciarPagoCreditoWeb = (monto: number) =>
    apiClient.post<{ data: PagoIniciado }>('/workspace/admin/mi-deuda/pagos/link', { monto }, { headers: authHeaders() })
      .then(({ data }) => data.data)

  const confirmarPago = (pagoId: number, codigo: string) =>
    apiClient.post<{ data: PagoConfirmado }>(`/pagos/${pagoId}/confirmar`, { codigo }, { headers: authHeaders() })
      .then(({ data }) => data.data)

  const consultarPago = (pagoId: number | string, timeout?: number) =>
    apiClient.get<{ data?: PagoEstado } & Partial<PagoEstado>>(`/pagos/${pagoId}`, { headers: authHeaders(), timeout })
      .then(({ data }) => (data.data ?? data) as PagoEstado)

  return { bancos, isLoadingBancos, bancosError, driver, modoPrueba, fetchBancos, iniciarPago, iniciarPagoDeuda, iniciarPagoCreditoWeb, validarPagoDeuda, confirmarPago, consultarPago }
}
