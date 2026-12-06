import axios from 'axios'
import { readonly, ref, shallowRef } from 'vue'
import apiClient from '@/app/apiClient'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'
import { getApiErrorMessage } from '@/utils/apiErrorMessage'
import type { ApprovalDetail, ApprovalListItem, ApprovalQueueFilter, ApprovalStatistics } from '../types'

interface PaginationPayload<T> {
  data: T[]
  current_page: number
  last_page: number
}

interface SuccessResponse<T> {
  data: T
  message?: string
}

const errorText = (error: unknown) =>
  axios.isAxiosError(error) && error.response?.status === 403
    ? 'No tienes permiso para ver las aprobaciones'
    : getApiErrorMessage(error)

export function useWorkspaceApprovalsApi() {
  const { authHeaders } = useAuthenticatedSession()
  const approvals = ref<ApprovalListItem[]>([])
  const statistics = shallowRef<ApprovalStatistics | null>(null)
  const approvalDetail = shallowRef<ApprovalDetail | null>(null)
  const isLoading = shallowRef(false)
  const isDetailLoading = shallowRef(false)
  const mutatingApprovalId = shallowRef<number | null>(null)
  const errorMessage = shallowRef('')
  const detailErrorMessage = shallowRef('')
  const successMessage = shallowRef('')
  const lastUpdated = shallowRef<Date | null>(null)
  let listRequest = 0
  let detailRequest = 0

  const clearMessages = () => {
    errorMessage.value = ''
    successMessage.value = ''
  }

  const fetchQueue = async (filter: ApprovalQueueFilter): Promise<ApprovalListItem[]> => {
    const entries: ApprovalListItem[] = []
    let page = 1
    let lastPage = 1
    do {
      const { data } = await apiClient.get<SuccessResponse<PaginationPayload<ApprovalListItem>>>(
        '/workspace/admin/aprobaciones',
        { headers: authHeaders(), params: { page, filtro: filter } },
      )
      entries.push(...data.data.data)
      lastPage = data.data.last_page
      page++
    } while (page <= lastPage)
    return entries
  }

  const refresh = async () => {
    const request = ++listRequest
    isLoading.value = true
    errorMessage.value = ''
    try {
      const [pending, history, stats] = await Promise.all([
        fetchQueue('pendientes'),
        fetchQueue('historico'),
        apiClient.get<SuccessResponse<ApprovalStatistics>>('/workspace/admin/aprobaciones/estadisticas', { headers: authHeaders() }),
      ])
      if (request !== listRequest) return
      approvals.value = [...pending, ...history]
      statistics.value = stats.data.data
      lastUpdated.value = new Date()
    } catch (error) {
      if (request !== listRequest) return
      approvals.value = []
      statistics.value = null
      lastUpdated.value = null
      errorMessage.value = errorText(error)
    } finally {
      if (request === listRequest) isLoading.value = false
    }
  }

  const fetchApprovalDetail = async (approvalId: number) => {
    const request = ++detailRequest
    isDetailLoading.value = true
    detailErrorMessage.value = ''
    approvalDetail.value = null
    try {
      const { data } = await apiClient.get<SuccessResponse<ApprovalDetail>>(
        `/workspace/admin/aprobaciones/${approvalId}`, { headers: authHeaders() },
      )
      if (request === detailRequest) approvalDetail.value = data.data
    } catch (error) {
      if (request === detailRequest) detailErrorMessage.value = errorText(error)
    } finally {
      if (request === detailRequest) isDetailLoading.value = false
    }
  }

  const mutate = async (id: number, action: 'aprobar' | 'rechazar' | 'suspender' | 'reactivar', motivo?: string) => {
    mutatingApprovalId.value = id
    clearMessages()
    try {
      const { data } = await apiClient.post<SuccessResponse<null>>(
        `/workspace/admin/aprobaciones/${id}/${action}`,
        motivo ? { motivo } : {},
        { headers: authHeaders() },
      )
      successMessage.value = data.message ?? 'Acción realizada correctamente.'
      await refresh()
      return true
    } catch (error) {
      errorMessage.value = errorText(error)
      return false
    } finally {
      mutatingApprovalId.value = null
    }
  }

  return {
    approvals: readonly(approvals), statistics: readonly(statistics), approvalDetail: readonly(approvalDetail),
    isLoading: readonly(isLoading), isDetailLoading: readonly(isDetailLoading),
    mutatingApprovalId: readonly(mutatingApprovalId), errorMessage: readonly(errorMessage),
    detailErrorMessage: readonly(detailErrorMessage), successMessage: readonly(successMessage),
    lastUpdated: readonly(lastUpdated), clearMessages, refresh, fetchApprovalDetail, mutate,
  }
}
