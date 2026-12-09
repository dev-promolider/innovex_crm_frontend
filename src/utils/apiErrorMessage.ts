import axios from 'axios'

const unavailableMessage = 'Esta sección todavía no está disponible'
const sessionExpiredMessage = 'Tu sesión expiró. Vuelve a iniciar sesión'
const forbiddenMessage = 'No tienes permiso para ver esta sección'
const retryMessage = 'No pudimos cargar la información. Inténtalo de nuevo'

interface ApiErrorMessageOptions {
  forbiddenMessage?: string
  unavailableMessage?: string
}

const firstFieldError = (errors: unknown): string | null => {
  if (!errors || typeof errors !== 'object') {
    return null
  }

  for (const messages of Object.values(errors)) {
    if (typeof messages === 'string' && messages.trim()) {
      return messages
    }

    if (Array.isArray(messages)) {
      const message = messages.find((item): item is string => typeof item === 'string' && item.trim().length > 0)
      if (message) {
        return message
      }
    }
  }

  return null
}

export const getApiErrorMessage = (error: unknown, options: ApiErrorMessageOptions = {}): string => {
  console.error('API request failed:', error)

  const response = axios.isAxiosError(error)
    ? error.response
    : error && typeof error === 'object' && 'response' in error
      ? (error as { response?: { status?: number; data?: { errors?: unknown } } }).response
      : null
  const status = response?.status

  if (status === 404) {
    return options.unavailableMessage ?? unavailableMessage
  }

  if (status === 401) {
    return sessionExpiredMessage
  }

  if (status === 403) {
    return options.forbiddenMessage ?? forbiddenMessage
  }

  if (status === 422) {
    return firstFieldError(response?.data?.errors) ?? retryMessage
  }

  return retryMessage
}

export const getPaymentErrorMessage = (error: unknown): string => {
  const fallback = getApiErrorMessage(error)
  if (!axios.isAxiosError(error)) return fallback
  const data = error.response?.data as { code?: unknown; codigo?: unknown } | undefined
  const code = String(data?.code ?? data?.codigo ?? '').toLowerCase()
  if (['saldo_insuficiente', 'insufficient_funds'].includes(code)) return 'Saldo insuficiente. Usa otra cuenta o agrega fondos antes de iniciar otro pago.'
  if (['banco_no_disponible', 'bank_unavailable'].includes(code) || error.response?.status === 503) return 'El banco no está disponible. Espera e inténtalo más tarde.'
  if (['tiempo_agotado', 'timeout'].includes(code) || error.code === 'ECONNABORTED') return 'Se agotó el tiempo de respuesta. Consulta el estado antes de iniciar otro pago.'
  if (['datos_invalidos', 'invalid_data'].includes(code) || error.response?.status === 422) return `Datos inválidos. Revisa los datos: ${fallback}`
  return fallback
}
