import { readonly, shallowRef } from 'vue'
import apiClient from '@/app/apiClient'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'
import { getApiErrorMessage } from '@/utils/apiErrorMessage'
import type { PaginatedPayload, RewardApplication } from '../types'

interface SuccessResponse<T> {
    status: string
    message?: string
    data: T
}

export function useRewardPostulationsApi() {
    const { authHeaders } = useAuthenticatedSession()
    const applications = shallowRef<RewardApplication[]>([])
    const isLoading = shallowRef(false)
    const isUpdating = shallowRef(false)
    const loadErrorMessage = shallowRef('')
    const actionErrorMessage = shallowRef('')
    const successMessage = shallowRef('')
    const pagination = shallowRef({
        current_page: 1,
        last_page: 1,
        per_page: 20,
        total: 0,
    })

    const fetchApplications = async (rewardId: number, page = 1) => {
        isLoading.value = true
        loadErrorMessage.value = ''

        try {
            const response = await apiClient.get<SuccessResponse<PaginatedPayload<RewardApplication>>>(
                `/workspace/admin/recompensas/${rewardId}/postulaciones?page=${page}&per_page=100`,
                { headers: authHeaders() },
            )
            applications.value = response.data.data.data ?? []
            pagination.value = {
                current_page: response.data.data.current_page ?? 1,
                last_page: response.data.data.last_page ?? 1,
                per_page: response.data.data.per_page ?? 100,
                total: response.data.data.total ?? applications.value.length,
            }
        } catch (error) {
            applications.value = []
            pagination.value = { current_page: 1, last_page: 1, per_page: 100, total: 0 }
            loadErrorMessage.value = getApiErrorMessage(error)
        } finally {
            isLoading.value = false
        }
    }

    const runAction = async (
        url: string,
        payload: Record<string, string> = {},
    ): Promise<boolean> => {
        isUpdating.value = true
        actionErrorMessage.value = ''
        successMessage.value = ''

        try {
            const response = await apiClient.post<SuccessResponse<unknown>>(
                url,
                payload,
                { headers: authHeaders() },
            )
            successMessage.value = response.data.message ?? 'La acción se completó correctamente.'
            return true
        } catch (error) {
            actionErrorMessage.value = getApiErrorMessage(error)
            return false
        } finally {
            isUpdating.value = false
        }
    }

    const proposeAward = (rewardId: number) => runAction(
        `/workspace/admin/recompensas/${rewardId}/proponer-adjudicacion`,
    )

    const selectApplication = (applicationId: number) => runAction(
        `/workspace/admin/postulaciones/${applicationId}/seleccionar`,
    )

    const rejectApplication = (applicationId: number) => runAction(
        `/workspace/admin/postulaciones/${applicationId}/rechazar`,
    )

    const confirmApplication = (applicationId: number) => runAction(
        `/workspace/admin/postulaciones/${applicationId}/confirmar`,
    )

    const revokeApplication = (applicationId: number, motivo: string) => runAction(
        `/workspace/admin/postulaciones/${applicationId}/revocar`,
        { motivo },
    )

    const deliverApplication = (applicationId: number) => runAction(
        `/workspace/admin/postulaciones/${applicationId}/entregar`,
    )

    return {
        applications: readonly(applications),
        isLoading: readonly(isLoading),
        isUpdating: readonly(isUpdating),
        loadErrorMessage: readonly(loadErrorMessage),
        actionErrorMessage: readonly(actionErrorMessage),
        successMessage: readonly(successMessage),
        pagination: readonly(pagination),
        fetchApplications,
        proposeAward,
        selectApplication,
        rejectApplication,
        confirmApplication,
        revokeApplication,
        deliverApplication,
    }
}
