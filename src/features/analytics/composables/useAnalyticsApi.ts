import apiClient from '@/app/apiClient'
import { useAuthenticatedSession } from '@/composables/useAuthenticatedSession'

export interface AnalyticsFilters {
  desde?: string
  hasta?: string
}

export interface OriginMetrics {
  cantidad: number
  monto: number
}

export interface CatalogBreakdown {
  por_origen?: { venta: OriginMetrics; catalogo: OriginMetrics }
  combinado?: OriginMetrics
}

export interface CatalogAnalyticsFilters extends AnalyticsFilters {
  incluir_catalogo?: 1
}

export interface AnalyticsSummary extends CatalogBreakdown {
  periodo: { desde: string; hasta: string }
  ventas: {
    aprobadas_cantidad: number
    aprobadas_monto: number
    pendientes_cantidad: number
    pendientes_monto: number
    rechazadas_cantidad: number
    rechazadas_monto: number
  }
  finanzas: { deuda_activa_monto: number }
  distribuidores: { activos: number }
  marketplace: { canjes_cantidad: number; puntos_utilizados: number }
}

export interface SalesByCampaign extends CatalogBreakdown {
  campana_id: number | null
  campana_nombre: string
  ventas: number
  monto: number
  ticket_promedio: number
}

export interface SalesByPeriod extends CatalogBreakdown {
  periodo: string
  ventas: number
  monto: number
}

export interface DistributorRankingItem extends CatalogBreakdown {
  membresia_id: number
  nombre: string
  rango: string | null
  nivel_confianza: number | null
  ventas: number
  monto: number
}

export interface LeaderNetworkHealth {
  membresia_id: number
  nombre: string
  rango: string | null
  nivel_confianza: number | null
  tamano_equipo_directo: number
  valor_salud_red: number | null
  score_final_calculado: number | null
  evaluado_at: string | null
}

interface SuccessResponse<T> {
  status: string
  data: T
}

const isOriginMetrics = (value: unknown): value is OriginMetrics => {
  if (!value || typeof value !== 'object') return false
  return 'cantidad' in value && typeof value.cantidad === 'number' && Number.isFinite(value.cantidad)
    && 'monto' in value && typeof value.monto === 'number' && Number.isFinite(value.monto)
}

const hasCatalogBreakdown = (value: unknown): boolean => {
  if (!value || typeof value !== 'object' || !('por_origen' in value) || !('combinado' in value)) return false
  const origins = value.por_origen
  return !!origins && typeof origins === 'object'
    && 'venta' in origins && isOriginMetrics(origins.venta)
    && 'catalogo' in origins && isOriginMetrics(origins.catalogo)
    && isOriginMetrics(value.combinado)
}

export function useAnalyticsApi() {
  const { authHeaders } = useAuthenticatedSession()

  const get = async <T>(path: string, params: object = {}) => {
    const response = await apiClient.get<SuccessResponse<T>>(path, {
      headers: authHeaders(),
      params,
    })

    const data = response.data.data
    if ('incluir_catalogo' in params && params.incluir_catalogo === 1) {
      const entries: unknown[] = Array.isArray(data) ? data : [data]
      if (!entries.every(hasCatalogBreakdown)) {
        throw new Error('La respuesta de analítica no contiene un desglose por origen válido.')
      }
    }
    return data
  }

  const fetchSummary = (filters: CatalogAnalyticsFilters = {}) =>
    get<AnalyticsSummary>('/workspace/admin/analytics/resumen', filters)

  const fetchSalesByCampaign = (filters: CatalogAnalyticsFilters = {}) =>
    get<SalesByCampaign[]>('/workspace/admin/analytics/ventas-por-campana', filters)

  const fetchSalesByPeriod = (filters: CatalogAnalyticsFilters & { granularidad?: 'day' | 'week' } = {}) =>
    get<SalesByPeriod[]>('/workspace/admin/analytics/ventas-por-periodo', filters)

  const fetchDistributorRanking = (filters: CatalogAnalyticsFilters & { patrocinador_id?: number; limit?: number } = {}) =>
    get<DistributorRankingItem[]>('/workspace/admin/analytics/distribuidores', filters)

  const fetchLeaderNetworkHealth = (filters: AnalyticsFilters = {}) =>
    get<LeaderNetworkHealth[]>('/workspace/admin/analytics/salud-red-lideres', filters)

  return {
    fetchSummary,
    fetchSalesByCampaign,
    fetchSalesByPeriod,
    fetchDistributorRanking,
    fetchLeaderNetworkHealth,
  }
}
