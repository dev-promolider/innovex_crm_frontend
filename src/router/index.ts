import { createRouter, createWebHistory } from 'vue-router'
import LoginView from '../views/inicio/LoginView.vue'
import ForgotPasswordView from '../views/inicio/ForgotPasswordView.vue'
import ResetPasswordView from '../views/inicio/ResetPasswordView.vue'
import DashboardView from '../views/dashboard/DashboardEntryView.vue'
import EmpresaWorkspaceView from '../views/empresas/EmpresaWorkspaceView.vue'
import EmpresaWorkspaceViewV2 from '../views/empresas/EmpresaWorkspaceViewV2.vue'
import EmpresasView from '../views/empresas/EmpresasView.vue'
import PuntosInnovexView from '../views/puntos-innovex/PuntosInnovexView.vue'
import CampanasView from '../views/campanas/CampanasView.vue'
import LideresView from '../views/lideres/LideresView.vue'
import AprobacionesView from '../views/aprobaciones/AprobacionesView.vue'
import ValidacionView from '../views/validacion/ValidacionView.vue'
import InventarioView from '../views/inventario/InventarioView.vue'
import DeudasView from '../views/deudas/DeudasView.vue'
import ContratosView from '../views/contratos/ContratosView.vue'
import RecompensasView from '../views/recompensas/RecompensasView.vue'
import ReportesView from '../views/reportes/ReportesView.vue'
import MetricasView from '../views/metricas/MetricasView.vue'
import ConfiguracionView from '../views/configuracion/ConfiguracionView.vue'
import PerfilView from '../views/perfil/PerfilView.vue'
import UsuariosView from '../views/usuarios/UsuariosView.vue'
import PrivacidadView from '../views/privacidad/PrivacidadView.vue'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  routes: [
    {
      path: '/',
      name: 'login',
      component: LoginView
    },
    {
      path: '/forgot-password',
      name: 'forgot-password',
      component: ForgotPasswordView
    },
    {
      path: '/reset-password',
      name: 'reset-password',
      component: ResetPasswordView
    },
    {
      path: '/dashboard',
      name: 'dashboard',
      component: DashboardView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/empresas',
      name: 'empresas',
      component: EmpresasView,
      meta: { requiresAuth: true, requiresSuperadmin: true }
    },
    {
      path: '/empresas/:empresaId',
      name: 'empresa-workspace',
      component: EmpresaWorkspaceView,
      meta: { requiresAuth: true, requiresSuperadmin: true }
    },
    {
      path: '/empresas/:empresaId/v2',
      name: 'empresa-workspace-v2',
      component: EmpresaWorkspaceViewV2,
      meta: { requiresAuth: true, requiresSuperadmin: true }
    },
    {
      path: '/campanas',
      name: 'campanas',
      component: CampanasView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/distribuidores',
      name: 'distribuidores',
      component: LideresView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/lideres',
      redirect: '/distribuidores',
    },
    {
      path: '/aprobaciones',
      name: 'aprobaciones',
      component: AprobacionesView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/validacion',
      name: 'validacion',
      component: ValidacionView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/inventario',
      name: 'inventario',
      component: InventarioView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/mi-catalogo',
      name: 'mi-catalogo',
      component: () => import('../views/catalogo/MiCatalogoView.vue'),
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/clientes',
      name: 'clientes',
      component: () => import('../views/clientes/ClientesView.vue'),
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/mis-cuotas',
      alias: '/mi-deuda',
      name: 'mis-cuotas',
      component: () => import('../views/cuotas/MisCuotasView.vue'),
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/pedidos-catalogo',
      name: 'pedidos-catalogo',
      component: () => import('../views/catalogo/PedidosCatalogoView.vue'),
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/deudas',
      name: 'deudas',
      component: DeudasView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/contratos',
      name: 'contratos',
      component: ContratosView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/recompensas',
      name: 'recompensas',
      component: RecompensasView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/reportes',
      name: 'reportes',
      component: ReportesView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/metricas',
      name: 'metricas',
      component: MetricasView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/perfil',
      name: 'perfil',
      component: PerfilView,
      meta: { requiresAuth: true }
    },
    {
      path: '/usuarios',
      name: 'usuarios',
      component: UsuariosView,
      meta: { requiresAuth: true, requiresSuperadmin: true }
    },
    {
      path: '/puntos-innovex',
      name: 'puntos-innovex',
      component: PuntosInnovexView,
      meta: { requiresAuth: true, requiresSuperadmin: true }
    },
    {
      path: '/configuracion',
      name: 'configuracion',
      component: ConfiguracionView,
      meta: { requiresAuth: true, requiresWorkspaceContext: true }
    },
    {
      path: '/catalogo/:slug',
      name: 'catalogo-publico',
      component: () => import('../views/catalogo/CatalogoPublicoView.vue'),
      meta: { public: true }
    },
    {
      path: '/privacidad',
      name: 'privacidad',
      component: PrivacidadView
    },
  ]
})

// Guard: si no hay token redirige al login
router.beforeEach((to, _from, next) => {
  if (to.meta.public) {
    next()
    return
  }

  const isAuthenticated = localStorage.getItem('token')
  const isSuperadmin = localStorage.getItem('user_es_superadmin') === 'true'
  const workspaceRole = localStorage.getItem('workspace_role') ?? ''
  const empresaId = localStorage.getItem('empresa_id') ?? ''
  const hasWorkspaceContext = empresaId.length > 0
  const hasPanelAccess = isSuperadmin || workspaceRole.length > 0 || hasWorkspaceContext

  if (to.meta.requiresAuth && !isAuthenticated) {
    next({ name: 'login' })
  } else if (to.meta.requiresAuth && !hasPanelAccess) {
    localStorage.clear()
    next({ name: 'login' })
  } else if (to.meta.requiresWorkspaceContext && !hasWorkspaceContext) {
    next({ name: isSuperadmin ? 'usuarios' : 'login' })
  } else if (to.meta.requiresSuperadmin && !isSuperadmin) {
    next({ name: 'dashboard' })
  } else {
    next()
  }
})

export default router
