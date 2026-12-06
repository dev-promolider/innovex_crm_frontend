import { shallowRef } from 'vue'
import { isAxiosError } from 'axios'
import apiClient from '@/app/apiClient'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'
import { getApiErrorMessage } from '@/utils/apiErrorMessage'
import type { MiDeuda, MovimientoDeuda } from '../types'

const BASE = '/workspace/admin/mi-deuda'

export function useMiDeudaApi(options: { incluirMovimientos?: boolean } = {}) {
  const { authHeaders } = useAuthenticatedSession()

  const deuda = shallowRef<MiDeuda | null>(null)
  const movimientos = shallowRef<MovimientoDeuda[]>([])
  const isLoadingDeuda = shallowRef(false)
  const deudaError = shallowRef('')

  const fetchMiDeuda = async () => {
    isLoadingDeuda.value = true
    deudaError.value = ''
    try {
      const [resumen, historial] = await Promise.all([
        apiClient.get<{ data?: MiDeuda } & Partial<MiDeuda>>(BASE, { headers: authHeaders() }),
        options.incluirMovimientos === false
          ? Promise.resolve(null)
          : apiClient.get<{ data?: MovimientoDeuda[] }>(`${BASE}/movimientos`, { headers: authHeaders() }),
      ])
      deuda.value = (resumen.data.data ?? resumen.data) as MiDeuda
      movimientos.value = historial?.data.data ?? []
    } catch (error) {
      deudaError.value = isAxiosError(error) && error.response?.status === 403
        ? 'Disponible solo para distribuidores'
        : getApiErrorMessage(error)
      deuda.value = null
      movimientos.value = []
    } finally {
      isLoadingDeuda.value = false
    }
  }

  return { deuda, movimientos, isLoadingDeuda, deudaError, fetchMiDeuda }
}
