import { readonly, shallowRef } from 'vue'
import apiClient from '@/app/apiClient'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'
import { getApiErrorMessage } from '@/utils/apiErrorMessage'

export interface PuntosGlobalesConfiguracion {
  id: number
  puntos_por_referido_confirmado: number
  activo: boolean
  actualizado_por_id: number | null
}

interface SuccessResponse<T> {
  status: string
  message?: string
  data: T
}

export interface PuntosGlobalesConfiguracionPayload {
  puntos_por_referido_confirmado: number
  activo: boolean
}

export function usePuntosGlobalesApi() {
  const { authHeaders } = useAuthenticatedSession()

  const config = shallowRef<PuntosGlobalesConfiguracion | null>(null)
  const isLoading = shallowRef(false)
  const isSaving = shallowRef(false)
  const errorMessage = shallowRef('')
  const successMessage = shallowRef('')

  const fetchConfig = async () => {
    isLoading.value = true
    errorMessage.value = ''

    try {
      const response = await apiClient.get<SuccessResponse<PuntosGlobalesConfiguracion>>(
        '/superadmin/puntos-globales/configuracion',
        { headers: authHeaders() },
      )
      config.value = response.data.data
    } catch (error) {
      config.value = null
      errorMessage.value = getApiErrorMessage(error)
    } finally {
      isLoading.value = false
    }
  }

  const saveConfig = async (payload: PuntosGlobalesConfiguracionPayload) => {
    isSaving.value = true
    errorMessage.value = ''
    successMessage.value = ''

    try {
      const response = await apiClient.put<SuccessResponse<PuntosGlobalesConfiguracion>>(
        '/superadmin/puntos-globales/configuracion',
        payload,
        { headers: authHeaders() },
      )
      config.value = response.data.data
      successMessage.value = response.data.message ?? 'La configuración de Puntos Innovex se guardó correctamente.'
    } catch (error) {
      errorMessage.value = getApiErrorMessage(error)
    } finally {
      isSaving.value = false
    }
  }

  return {
    config: readonly(config),
    isLoading: readonly(isLoading),
    isSaving: readonly(isSaving),
    errorMessage: readonly(errorMessage),
    successMessage: readonly(successMessage),
    fetchConfig,
    saveConfig,
  }
}
