import { shallowRef } from 'vue'
import apiClient from '@/app/apiClient'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'
import { getApiErrorMessage } from '@/utils/apiErrorMessage'
import type { MovimientoDeuda } from '../types'

interface PaginaMovimientos {
  data: MovimientoDeuda[]
  current_page: number
  last_page: number
}

export function useMovimientosCredito() {
  const { authHeaders } = useAuthenticatedSession()
  const movimientos = shallowRef<MovimientoDeuda[]>([])
  const isLoading = shallowRef(false)
  const error = shallowRef('')
  const fetchMovimientos = async () => {
    if (isLoading.value) return
    isLoading.value = true
    error.value = ''
    try {
      const resultado: MovimientoDeuda[] = []
      let pagina = 1
      let ultima = 1
      do {
        const { data } = await apiClient.get<PaginaMovimientos>('/workspace/admin/mi-deuda/movimientos', {
          headers: authHeaders(), params: { page: pagina, per_page: 100 },
        })
        if (!Array.isArray(data.data) || !Number.isInteger(data.last_page) || data.last_page < 1) {
          throw new Error('Respuesta inválida del historial de movimientos')
        }
        resultado.push(...data.data)
        ultima = data.last_page
        pagina++
      } while (pagina <= ultima)
      movimientos.value = resultado
    } catch (e) {
      error.value = getApiErrorMessage(e)
    } finally {
      isLoading.value = false
    }
  }
  return { movimientos, isLoading, error, fetchMovimientos }
}
