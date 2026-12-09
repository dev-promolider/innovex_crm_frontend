<script setup lang="ts">
import axios from 'axios'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref } from 'vue'
import { useRoute } from 'vue-router'
import apiClient from '@/app/apiClient'
import PhoneInput from '@/components/shared/PhoneInput.vue'
import {
  BadgeCheck, Check, ClipboardList, Headset, Lock, Mail, MapPin, Minus, Package,
  Plus, ShieldCheck, ShoppingBag, StickyNote, User, UserCheck,
} from 'lucide-vue-next'
import {
  FIELD_LIMITS,
  isValidEmail,
  sanitizeEmail,
  sanitizePersonName,
  sanitizeText,
} from '@/utils/fieldRules'

interface CatalogoKit {
  kit_id: number
  nombre: string
  descripcion: string | null
  contenido: string | null
  precio: number
  imagen_url: string | null
  stock_disponible: number
  disponible: boolean
}

interface CatalogoCampana {
  id: number
  nombre: string
  descripcion: string | null
  imagen_url: string | null
  fecha_fin: string | null
  kits: CatalogoKit[]
}

interface CatalogoPublico {
  distribuidor: string
  distribuidor_telefono?: string | null
  empresa: { nombre: string; logo_url: string | null }
  campanas: CatalogoCampana[]
}

interface PedidoCreado {
  codigo: string
  estado: string
}

interface GoogleRecaptcha {
  ready(callback: () => void): void
  render(
    container: HTMLElement,
    parameters: {
      sitekey: string
      theme: 'dark'
      size: 'normal'
      callback: (token: string) => void
      'expired-callback': () => void
      'error-callback': () => void
    },
  ): number
  reset(widgetId?: number): void
}

type RecaptchaWindow = Window & {
  grecaptcha?: GoogleRecaptcha
  __innovexRecaptchaScriptPromise?: Promise<GoogleRecaptcha>
}

const recaptchaWindow = window as RecaptchaWindow
const recaptchaScriptUrl = 'https://www.google.com/recaptcha/api.js?render=explicit'

const loadRecaptchaScript = (): Promise<GoogleRecaptcha> => {
  if (recaptchaWindow.grecaptcha) return Promise.resolve(recaptchaWindow.grecaptcha)
  if (recaptchaWindow.__innovexRecaptchaScriptPromise) return recaptchaWindow.__innovexRecaptchaScriptPromise

  const scriptPromise = new Promise<GoogleRecaptcha>((resolve, reject) => {
    const existingScript = document.querySelector<HTMLScriptElement>(`script[src="${recaptchaScriptUrl}"]`)
    const script = existingScript ?? document.createElement('script')

    script.addEventListener('load', () => {
      if (recaptchaWindow.grecaptcha) resolve(recaptchaWindow.grecaptcha)
      else reject(new Error('reCAPTCHA no está disponible.'))
    }, { once: true })
    script.addEventListener('error', () => reject(new Error('No se pudo cargar reCAPTCHA.')), { once: true })

    if (!existingScript) {
      script.src = recaptchaScriptUrl
      script.async = true
      script.defer = true
      document.head.append(script)
    }
  })

  recaptchaWindow.__innovexRecaptchaScriptPromise = scriptPromise
  void scriptPromise.catch(() => {
    recaptchaWindow.__innovexRecaptchaScriptPromise = undefined
  })

  return scriptPromise
}

const route = useRoute()
const slug = computed(() => String(route.params.slug ?? ''))

type LoadState = 'loading' | 'ready' | 'invalid' | 'error'
const loadState = ref<LoadState>('loading')
const catalogo = ref<CatalogoPublico | null>(null)
const cantidades = reactive<Record<number, number>>({})

const form = reactive({ nombres: '', apellidos: '', telefono: '', email: '', documento: '', direccionEntrega: '', distritoEntrega: '' })
const errors = reactive<Record<string, string>>({})
const submitError = ref('')
const submitting = ref(false)
const pedido = ref<PedidoCreado | null>(null)
const formRef = ref<HTMLElement | null>(null)

const recaptchaSiteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY?.trim() ?? ''
const recaptchaContainer = ref<HTMLDivElement | null>(null)
const recaptchaToken = ref('')
const recaptchaApi = ref<GoogleRecaptcha | null>(null)
const recaptchaWidgetId = ref<number | null>(null)

const resetRecaptcha = () => {
  recaptchaToken.value = ''
  if (recaptchaApi.value && recaptchaWidgetId.value !== null) {
    recaptchaApi.value.reset(recaptchaWidgetId.value)
  }
}

const renderRecaptcha = () => {
  if (!recaptchaSiteKey || !recaptchaContainer.value || recaptchaWidgetId.value !== null) return

  void loadRecaptchaScript()
    .then((api) => {
      recaptchaApi.value = api
      api.ready(() => {
        if (!recaptchaContainer.value || recaptchaWidgetId.value !== null) return
        try {
          recaptchaWidgetId.value = api.render(recaptchaContainer.value, {
            sitekey: recaptchaSiteKey,
            theme: 'dark',
            size: 'normal',
            callback: (token) => { recaptchaToken.value = token },
            'expired-callback': () => { recaptchaToken.value = '' },
            'error-callback': () => { recaptchaToken.value = '' },
          })
        } catch {
          submitError.value = 'No se pudo cargar la verificación. Inténtalo de nuevo.'
        }
      })
    })
    .catch(() => {
      submitError.value = 'No se pudo cargar la verificación. Inténtalo de nuevo.'
    })
}

const loadCatalogo = async () => {
  if (!catalogo.value) loadState.value = 'loading'
  try {
    const { data } = await apiClient.get<{ data: CatalogoPublico }>(
      `/public/catalogo/${encodeURIComponent(slug.value)}`,
    )
    catalogo.value = data.data
    loadState.value = 'ready'
    await nextTick()
    renderRecaptcha()
  } catch (error) {
    if (catalogo.value) return
    loadState.value = axios.isAxiosError(error) && error.response?.status === 404 ? 'invalid' : 'error'
  }
}

onMounted(loadCatalogo)
onBeforeUnmount(resetRecaptcha)

const hasKits = computed(() => catalogo.value?.campanas.some((c) => c.kits.length > 0) ?? false)

const campanasConKits = computed(() => catalogo.value?.campanas.filter((c) => c.kits.length > 0) ?? [])
const mostrarPestanas = computed(() => campanasConKits.value.length > 1)

// 'todas' o el id de una campaña; ?campana=ID abre esa pestaña si existe y, si no, cae en "Todas".
const campanaParam = Number(Array.isArray(route.query.campana) ? route.query.campana[0] : route.query.campana)
const campanaSeleccionada = ref<'todas' | number>(Number.isInteger(campanaParam) && campanaParam > 0 ? campanaParam : 'todas')

const campanaActiva = computed<'todas' | number>(() =>
  campanaSeleccionada.value !== 'todas' && campanasConKits.value.some((c) => c.id === campanaSeleccionada.value)
    ? campanaSeleccionada.value
    : 'todas',
)

const campanasVisibles = computed(() =>
  campanaActiva.value === 'todas'
    ? campanasConKits.value
    : campanasConKits.value.filter((c) => c.id === campanaActiva.value),
)

const kitsVisibles = computed(() =>
  campanasVisibles.value.flatMap((campana) => campana.kits.map((kit) => ({ kit, campana }))),
)

const totalKitsTodas = computed(() => campanasConKits.value.reduce((sum, c) => sum + c.kits.length, 0))

// Con una sola campaña a la vista se muestra su encabezado; en "Todas" se etiqueta cada kit.
const campanaUnica = computed(() => (campanasVisibles.value.length === 1 ? campanasVisibles.value[0] : null))

const items = computed(() =>
  Object.entries(cantidades)
    .map(([kitId, cantidad]) => ({ kit_id: Number(kitId), cantidad }))
    .filter((item) => item.cantidad > 0),
)
const totalUnidades = computed(() => items.value.reduce((sum, item) => sum + item.cantidad, 0))

const setCantidad = (kit: CatalogoKit, value: number) => {
  const safe = Number.isFinite(value) ? Math.floor(value) : 0
  cantidades[kit.kit_id] = Math.max(0, Math.min(kit.stock_disponible, safe))
}

const onCantidadInput = (kit: CatalogoKit, event: Event) => {
  const target = event.target as HTMLInputElement
  setCantidad(kit, Number(target.value.replace(/\D/g, '')))
  target.value = String(cantidades[kit.kit_id] ?? 0)
}

const clearErrors = () => {
  Object.keys(errors).forEach((key) => delete errors[key])
}

const validate = (): boolean => {
  clearErrors()
  if (!form.nombres.trim()) errors.nombres = 'Tus nombres son obligatorios.'
  if (!form.apellidos.trim()) errors.apellidos = 'Tus apellidos son obligatorios.'
  const phoneDigits = form.telefono.replace(/\D/g, '')
  if (!form.telefono) errors.telefono = 'Tu teléfono es obligatorio.'
  else if (phoneDigits.length < 6 || phoneDigits.length > 15) errors.telefono = 'El teléfono no tiene un formato válido.'
  if (!form.email.trim()) errors.email = 'Tu correo electrónico es obligatorio.'
  else if (!isValidEmail(form.email.trim())) errors.email = 'El correo electrónico no tiene un formato válido.'
  if (items.value.length === 0) errors.items = 'Selecciona al menos un producto.'
  if (recaptchaSiteKey && !recaptchaToken.value) errors.captcha = 'Por favor confirma que no eres un robot.'
  return Object.keys(errors).length === 0
}

const errorMessageFor = (error: unknown): string => {
  if (!axios.isAxiosError(error) || !error.response) {
    return 'No pudimos enviar tu pedido. Revisa tu conexión e inténtalo de nuevo.'
  }
  const { status, data } = error.response as {
    status: number
    data?: { message?: string; errors?: Record<string, string[]> }
  }
  const apiMessage = typeof data?.message === 'string' ? data.message : ''
  const firstField = data?.errors ? Object.values(data.errors).flat()[0] : ''

  if (status === 404) return 'Este catálogo ya no está disponible. Verifica el enlace con tu distribuidor.'
  if (status === 409) return apiMessage || 'No hay suficiente stock de alguno de los productos seleccionados.'
  if (status === 429) return 'Has enviado muchas solicitudes. Espera un momento e inténtalo de nuevo.'
  if (status === 422) return firstField || apiMessage || 'Revisa los datos ingresados e inténtalo de nuevo.'
  return 'No pudimos enviar tu pedido. Inténtalo de nuevo en unos minutos.'
}

const submit = async () => {
  submitError.value = ''
  if (!validate()) {
    await nextTick()
    formRef.value?.querySelector('[aria-invalid="true"], .field-error')?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    return
  }

  submitting.value = true
  try {
    const documento = form.documento.trim()
    const direccionEntrega = form.direccionEntrega.trim()
    const distritoEntrega = form.distritoEntrega.trim()
    const { data } = await apiClient.post<{ data: PedidoCreado }>(
      `/public/catalogo/${encodeURIComponent(slug.value)}/pedidos`,
      {
        comprador: {
          nombres: form.nombres.trim(),
          apellidos: form.apellidos.trim(),
          telefono: form.telefono,
          email: form.email.trim(),
          ...(documento ? { documento } : {}),
        },
        items: items.value,
        ...(direccionEntrega ? { direccion_entrega: direccionEntrega } : {}),
        ...(distritoEntrega ? { distrito_entrega: distritoEntrega } : {}),
        ...(recaptchaSiteKey ? { captcha_token: recaptchaToken.value } : {}),
      },
    )
    pedido.value = data.data
    window.scrollTo({ top: 0 })
  } catch (error) {
    submitError.value = errorMessageFor(error)
    resetRecaptcha()
    if (axios.isAxiosError(error) && [409, 422].includes(error.response?.status ?? 0)) {
      void loadCatalogo()
    }
  } finally {
    submitting.value = false
  }
}

// --- Solo presentación: iniciales, WhatsApp, stock, detalle del resumen ---
const logoFailed = ref(false)
const imgFailed = reactive<Record<number, boolean>>({})

const iniciales = computed(() => {
  const words = (catalogo.value?.empresa.nombre ?? '').trim().split(/\s+/).filter(Boolean)
  return (words.slice(0, 2).map((w) => w[0]).join('') || 'C').toUpperCase()
})

const whatsappDigits = computed(() => (catalogo.value?.distribuidor_telefono ?? '').replace(/\D/g, ''))
const whatsappUrl = (text?: string) =>
  `https://wa.me/${whatsappDigits.value}${text ? `?text=${encodeURIComponent(text)}` : ''}`
const whatsappPedidoUrl = computed(() =>
  whatsappUrl(`Hola, acabo de solicitar un pedido en tu catálogo. Mi código es ${pedido.value?.codigo ?? ''}.`),
)

const money = (value: number) =>
  `US$ ${value.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

const stockLevel = (kit: CatalogoKit): 'out' | 'low' | 'ok' =>
  !kit.disponible || kit.stock_disponible <= 0 ? 'out' : kit.stock_disponible <= 3 ? 'low' : 'ok'

const detalle = computed(() => {
  const byId = new Map<number, CatalogoKit>()
  catalogo.value?.campanas.forEach((c) => c.kits.forEach((k) => byId.set(k.kit_id, k)))
  return items.value.flatMap((item) => {
    const kit = byId.get(item.kit_id)
    return kit ? [{ kit, cantidad: item.cantidad, subtotal: kit.precio * item.cantidad }] : []
  })
})
const totalPedido = computed(() => detalle.value.reduce((sum, d) => sum + d.subtotal, 0))

const irAlFormulario = () => {
  document.getElementById('solicitar')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
}
</script>

<template>
  <div class="catalogo-page" :class="{ 'has-bar': catalogo && hasKits && !pedido && loadState === 'ready' }">
    <header class="hero">
      <span class="hero-glow hero-glow-a" aria-hidden="true"></span>
      <span class="hero-glow hero-glow-b" aria-hidden="true"></span>
      <div class="hero-inner">
        <div v-if="catalogo" class="brand">
          <img
            v-if="catalogo.empresa.logo_url && !logoFailed"
            :src="catalogo.empresa.logo_url"
            alt=""
            class="brand-logo"
            @error="logoFailed = true"
          />
          <span v-else class="brand-logo brand-iniciales" aria-hidden="true">{{ iniciales }}</span>
          <span class="brand-name">{{ catalogo.empresa.nombre }}</span>
        </div>
        <div v-else class="brand" aria-hidden="true">
          <span class="brand-logo sk-dark"></span>
          <span class="sk-dark sk-line w-160"></span>
        </div>

        <h1 class="hero-title">Elige tus kits y solicita tu pedido</h1>
        <p class="hero-sub">Tu distribuidor te contactará para confirmar tu pedido y coordinar la entrega.</p>

        <ol class="steps" aria-label="Cómo funciona">
          <li><span class="step-ico"><ShoppingBag :size="20" aria-hidden="true" /></span><span><b>1</b> Elige tus kits</span></li>
          <li><span class="step-ico"><ClipboardList :size="20" aria-hidden="true" /></span><span><b>2</b> Solicita tu pedido</span></li>
          <li><span class="step-ico"><UserCheck :size="20" aria-hidden="true" /></span><span><b>3</b> Tu distribuidor te contacta</span></li>
        </ol>

        <div v-if="catalogo && catalogo.distribuidor" class="atiende">
          <span class="atiende-chip"><User :size="16" aria-hidden="true" /> Te atiende: {{ catalogo.distribuidor }}</span>
          <a v-if="whatsappDigits" class="btn-whatsapp" :href="whatsappUrl()" target="_blank" rel="noopener noreferrer">
            <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.500-6.100c-.2-.1-1.500-.7-1.700-.8s-.4-.1-.6.100-.6.800-.8 1-.3.200-.6.100a6.700 6.700 0 0 1-3.300-2.900c-.2-.4.200-.4.700-1.300.1-.2 0-.3 0-.4l-.8-1.800c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.300 3 3 0 0 0-.9 2.200 5.200 5.200 0 0 0 1.100 2.800 11.800 11.800 0 0 0 4.500 4c1.700.7 2.300.8 3.200.6a2.700 2.700 0 0 0 1.800-1.300 2.200 2.200 0 0 0 .2-1.300c-.1-.1-.3-.2-.5-.3z"/></svg>
            <span>WhatsApp</span>
          </a>
        </div>
      </div>
    </header>

    <main class="catalogo-main">
      <!-- Cargando -->
      <div v-if="loadState === 'loading'" role="status" aria-label="Cargando catálogo" class="fade-in">
        <ul class="kit-list" aria-hidden="true">
          <li v-for="n in 3" :key="n" class="kit-card">
            <div class="kit-media sk"></div>
            <div class="kit-body"><span class="sk sk-line w-100"></span><span class="sk sk-line w-160 h-20"></span><span class="sk sk-line w-240"></span><span class="sk sk-line w-100 h-28"></span><span class="sk sk-block"></span></div>
          </li>
        </ul>
      </div>

      <div v-else-if="loadState === 'invalid'" class="state-card fade-in" role="alert">
        <div class="state-icon" aria-hidden="true"><Package :size="32" /></div>
        <h2>Enlace no válido</h2>
        <p>Este catálogo no está disponible. Verifica el enlace con tu distribuidor.</p>
      </div>

      <div v-else-if="loadState === 'error'" class="state-card fade-in" role="alert">
        <div class="state-icon" aria-hidden="true"><Package :size="32" /></div>
        <h2>No pudimos cargar el catálogo</h2>
        <p>Parece que hubo un problema de conexión. Inténtalo de nuevo en unos segundos.</p>
        <button type="button" class="btn-primary" @click="loadCatalogo">Reintentar</button>
      </div>

      <!-- Confirmación -->
      <section v-else-if="pedido" class="state-card confirmation fade-in" role="status">
        <div class="check" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path class="check-path" d="M5 12.5l4.5 4.5L19 7.5" /></svg>
        </div>
        <h2>¡Pedido recibido!</h2>
        <p class="codigo-label">Código de tu pedido</p>
        <p class="codigo">{{ pedido.codigo }}</p>

        <ul v-if="detalle.length" class="resumen-lista confirm-resumen" aria-label="Resumen del pedido">
          <li v-for="d in detalle" :key="d.kit.kit_id">
            <span class="r-name">{{ d.cantidad }} × {{ d.kit.nombre }}</span>
            <span class="r-sub">{{ money(d.subtotal) }}</span>
          </li>
          <li class="r-total"><span>Total referencial</span><span>{{ money(totalPedido) }}</span></li>
        </ul>

        <div class="next-steps">
          <h3>¿Qué sigue?</h3>
          <p>Tu distribuidor se pondrá en contacto contigo para confirmar el pedido y coordinar la entrega.</p>
        </div>

        <a v-if="whatsappDigits" class="btn-whatsapp btn-block" :href="whatsappPedidoUrl" target="_blank" rel="noopener noreferrer">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2z"/></svg>
          <span>Escribir a mi distribuidor por WhatsApp</span>
        </a>
      </section>

      <template v-else-if="catalogo">
        <div v-if="!hasKits" class="state-card fade-in" role="status">
          <div class="state-icon" aria-hidden="true"><Package :size="32" /></div>
          <h2>Este vendedor aún no tiene kits disponibles</h2>
          <p>Vuelve a intentarlo más tarde o consulta con tu distribuidor.</p>
        </div>

        <form v-else ref="formRef" class="fade-in" novalidate @submit.prevent="submit">
          <div class="layout">
            <div class="col-main">
              <section class="campana">
                <div v-if="mostrarPestanas" class="campana-tabs" role="tablist" aria-label="Campañas">
                  <button
                    type="button"
                    role="tab"
                    class="campana-tab"
                    :class="{ active: campanaActiva === 'todas' }"
                    :aria-selected="campanaActiva === 'todas'"
                    @click="campanaSeleccionada = 'todas'"
                  >
                    Todas <span class="count">{{ totalKitsTodas }}</span>
                  </button>
                  <button
                    v-for="c in campanasConKits"
                    :key="c.id"
                    type="button"
                    role="tab"
                    class="campana-tab"
                    :class="{ active: campanaActiva === c.id }"
                    :aria-selected="campanaActiva === c.id"
                    @click="campanaSeleccionada = c.id"
                  >
                    {{ c.nombre }} <span class="count">{{ c.kits.length }}</span>
                  </button>
                </div>

                <template v-if="campanaUnica">
                  <h2 class="campana-title">{{ campanaUnica.nombre }}</h2>
                  <p v-if="campanaUnica.descripcion" class="campana-desc">{{ campanaUnica.descripcion }}</p>
                  <p v-if="campanaUnica.fecha_fin" class="campana-desc">Disponible hasta el {{ campanaUnica.fecha_fin }}</p>
                </template>
                <h2 v-else class="campana-title">Todas las campañas</h2>

                <ul class="kit-list">
                  <li
                    v-for="{ kit, campana } in kitsVisibles"
                    :key="kit.kit_id"
                    class="kit-card"
                    :class="{ 'is-soldout': stockLevel(kit) === 'out', 'is-selected': (cantidades[kit.kit_id] ?? 0) > 0 }"
                  >
                    <div class="kit-media">
                      <img
                        v-if="(kit.imagen_url || campana.imagen_url) && !imgFailed[kit.kit_id]"
                        :src="kit.imagen_url || campana.imagen_url || ''"
                        :alt="kit.nombre"
                        class="kit-img"
                        loading="lazy"
                        @error="imgFailed[kit.kit_id] = true"
                      />
                      <div v-else class="kit-img-empty" aria-hidden="true"><Package :size="56" :stroke-width="1.5" /></div>
                      <span class="kit-campana-tag">{{ campana.nombre }}</span>
                      <span v-if="(cantidades[kit.kit_id] ?? 0) > 0" class="kit-check" aria-hidden="true"><Check :size="18" :stroke-width="3" /></span>
                    </div>
                    <div class="kit-body">
                      <h3 class="kit-name">{{ kit.nombre }}</h3>
                      <p v-if="kit.descripcion" class="kit-desc">{{ kit.descripcion }}</p>
                      <div class="kit-price-block">
                        <p class="kit-price"><small>US$</small> {{ kit.precio.toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) }}</p>
                        <span class="kit-price-label">precio referencial</span>
                      </div>
                      <span class="stock-badge" :class="`stock-${stockLevel(kit)}`">
                        <i aria-hidden="true"></i>{{ stockLevel(kit) === 'out' ? 'Agotado' : `Quedan ${kit.stock_disponible}` }}
                      </span>

                      <div class="kit-action">
                        <button v-if="stockLevel(kit) === 'out'" type="button" class="btn-add" disabled>Agotado</button>
                        <button
                          v-else-if="(cantidades[kit.kit_id] ?? 0) <= 0"
                          type="button"
                          class="btn-add"
                          :aria-label="`Agregar ${kit.nombre} al pedido`"
                          @click="setCantidad(kit, 1)"
                        >
                          <Plus :size="18" aria-hidden="true" /> Agregar
                        </button>
                        <div v-else class="qty" role="group" :aria-label="`Cantidad de ${kit.nombre}`">
                          <button type="button" :aria-label="`Quitar uno de ${kit.nombre}`" @click="setCantidad(kit, (cantidades[kit.kit_id] ?? 0) - 1)"><Minus :size="20" aria-hidden="true" /></button>
                          <input
                            :value="cantidades[kit.kit_id] ?? 0"
                            type="text"
                            inputmode="numeric"
                            maxlength="4"
                            :aria-label="`Cantidad de ${kit.nombre}`"
                            @input="onCantidadInput(kit, $event)"
                          />
                          <button type="button" :aria-label="`Agregar uno de ${kit.nombre}`" :disabled="(cantidades[kit.kit_id] ?? 0) >= kit.stock_disponible" @click="setCantidad(kit, (cantidades[kit.kit_id] ?? 0) + 1)"><Plus :size="20" aria-hidden="true" /></button>
                        </div>
                      </div>
                    </div>
                  </li>
                </ul>
              </section>

              <p v-if="errors.items" class="field-error items-error" role="alert">{{ errors.items }}</p>

              <section id="solicitar" class="request-card">
                <h2>Solicita tu pedido</h2>
                <p class="request-sub">{{ totalUnidades }} {{ totalUnidades === 1 ? 'unidad seleccionada' : 'unidades seleccionadas' }}</p>

                <fieldset class="form-group">
                  <legend><span class="num">1</span> Tus datos</legend>
                  <label class="field">
                    <span>Nombres</span>
                    <span class="input-wrap">
                      <User class="input-ico" :size="18" aria-hidden="true" />
                      <input v-model="form.nombres" type="text" autocomplete="given-name" :maxlength="FIELD_LIMITS.personName" :aria-invalid="!!errors.nombres" @input="form.nombres = sanitizePersonName(form.nombres)" />
                    </span>
                    <small v-if="errors.nombres" class="field-error" role="alert">{{ errors.nombres }}</small>
                  </label>
                  <label class="field">
                    <span>Apellidos</span>
                    <span class="input-wrap">
                      <User class="input-ico" :size="18" aria-hidden="true" />
                      <input v-model="form.apellidos" type="text" autocomplete="family-name" :maxlength="FIELD_LIMITS.personName" :aria-invalid="!!errors.apellidos" @input="form.apellidos = sanitizePersonName(form.apellidos)" />
                    </span>
                    <small v-if="errors.apellidos" class="field-error" role="alert">{{ errors.apellidos }}</small>
                  </label>
                </fieldset>

                <fieldset class="form-group">
                  <legend><span class="num">2</span> Contacto</legend>
                  <div class="field">
                    <span>Teléfono</span>
                    <PhoneInput v-model="form.telefono" required :invalid="!!errors.telefono" />
                    <small v-if="errors.telefono" class="field-error" role="alert">{{ errors.telefono }}</small>
                  </div>
                  <label class="field">
                    <span>Correo electrónico</span>
                    <span class="input-wrap">
                      <Mail class="input-ico" :size="18" aria-hidden="true" />
                      <input v-model="form.email" type="email" autocomplete="email" :maxlength="FIELD_LIMITS.email" :aria-invalid="!!errors.email" @input="form.email = sanitizeEmail(form.email)" />
                    </span>
                    <small v-if="errors.email" class="field-error" role="alert">{{ errors.email }}</small>
                  </label>
                  <label class="field">
                    <span>Dirección o referencia de entrega <em>(opcional)</em></span>
                    <span class="input-wrap">
                      <MapPin class="input-ico" :size="18" aria-hidden="true" />
                      <input v-model="form.direccionEntrega" type="text" autocomplete="street-address" :maxlength="FIELD_LIMITS.address" @input="form.direccionEntrega = sanitizeText(form.direccionEntrega, FIELD_LIMITS.address)" />
                    </span>
                  </label>
                  <label class="field">
                    <span>Distrito o ciudad <em>(opcional)</em></span>
                    <span class="input-wrap">
                      <MapPin class="input-ico" :size="18" aria-hidden="true" />
                      <input v-model="form.distritoEntrega" type="text" autocomplete="address-level2" :maxlength="FIELD_LIMITS.address" @input="form.distritoEntrega = sanitizeText(form.distritoEntrega, FIELD_LIMITS.address)" />
                    </span>
                  </label>
                </fieldset>

                <fieldset class="form-group">
                  <legend><span class="num">3</span> Notas</legend>
                  <label class="field">
                    <span>Documento <em>(opcional)</em></span>
                    <span class="input-wrap">
                      <StickyNote class="input-ico" :size="18" aria-hidden="true" />
                      <input v-model="form.documento" type="text" maxlength="30" @input="form.documento = sanitizeText(form.documento, 30)" />
                    </span>
                  </label>
                </fieldset>

                <div v-if="recaptchaSiteKey" class="recaptcha-box">
                  <div ref="recaptchaContainer" class="recaptcha-widget"></div>
                </div>
                <small v-if="errors.captcha" class="field-error" role="alert">{{ errors.captcha }}</small>

                <p v-if="submitError" class="submit-error" role="alert">{{ submitError }}</p>

                <button type="submit" class="btn-primary btn-lg btn-block" :disabled="submitting" :aria-busy="submitting">
                  <span v-if="submitting" class="spinner" aria-hidden="true"></span>
                  {{ submitting ? 'Enviando…' : 'Solicitar pedido' }}
                </button>
                <p class="secure-note"><Lock :size="15" aria-hidden="true" /> No se realiza ningún pago en esta página</p>
              </section>
            </div>

            <aside class="col-side" aria-label="Resumen del pedido">
              <div class="resumen-card">
                <h2>Tu pedido</h2>
                <p v-if="!detalle.length" class="resumen-vacio">Aún no agregaste kits.</p>
                <ul v-else class="resumen-lista">
                  <li v-for="d in detalle" :key="d.kit.kit_id">
                    <span class="r-name">{{ d.cantidad }} × {{ d.kit.nombre }}</span>
                    <span class="r-sub">{{ money(d.subtotal) }}</span>
                  </li>
                </ul>
                <div class="r-total">
                  <span>Total referencial</span>
                  <Transition name="pop" mode="out-in"><strong :key="totalPedido">{{ money(totalPedido) }}</strong></Transition>
                </div>
                <button type="button" class="btn-primary btn-block" :disabled="!totalUnidades" @click="irAlFormulario">Continuar</button>
              </div>
            </aside>
          </div>

          <div class="summary-bar" role="region" aria-label="Resumen del pedido">
            <p class="bar-text">
              <span>{{ totalUnidades }} {{ totalUnidades === 1 ? 'unidad' : 'unidades' }}</span>
              <Transition name="pop" mode="out-in"><strong :key="totalPedido">{{ money(totalPedido) }}</strong></Transition>
            </p>
            <button type="button" class="btn-primary" :disabled="!totalUnidades" @click="irAlFormulario">Continuar</button>
          </div>
        </form>
      </template>
    </main>

    <section v-if="catalogo" class="trust" aria-label="Por qué confiar">
      <ul>
        <li><ShieldCheck :size="22" aria-hidden="true" /><span>Sin pagos en línea</span></li>
        <li><Headset :size="22" aria-hidden="true" /><span>Atención personalizada por WhatsApp</span></li>
        <li><BadgeCheck :size="22" aria-hidden="true" /><span>Pedido confirmado por tu distribuidor</span></li>
      </ul>
    </section>

    <footer class="catalogo-footer">
      <p v-if="catalogo">© {{ new Date().getFullYear() }} {{ catalogo.empresa.nombre }}</p>
    </footer>
  </div>
</template>

<style>
:root {
  --cat-bg: #f5f7fb;
  --cat-surface: #ffffff;
  --cat-surface-2: #f0f4fb;
  --cat-text: #0b1b3a;
  --cat-muted: #5b6b8c;
  --cat-border: #e3e9f5;
  --cat-border-strong: #c9d4ea;
  --cat-brand: #1d6fd8;
  --cat-brand-2: #19b5fe;
  --cat-brand-gradient: linear-gradient(135deg, #1d6fd8 0%, #19b5fe 100%);
  --cat-brand-text: #1558ad;
  --cat-navy: #0b1b3a;
  --cat-navy-2: #1d4f9c;
  --cat-success: #16a34a;
  --cat-success-text: #15803d;
  --cat-success-bg: #e8f7ee;
  --cat-warning: #f59e0b;
  --cat-warning-text: #92590a;
  --cat-warning-bg: #fef3dc;
  --cat-danger: #dc2626;
  --cat-danger-bg: #fdecec;
  --cat-radius-card: 16px;
  --cat-radius-input: 12px;
  --cat-shadow-sm: 0 1px 2px rgba(11, 27, 58, 0.06), 0 2px 8px rgba(11, 27, 58, 0.04);
  --cat-shadow: 0 1px 2px rgba(11, 27, 58, 0.06), 0 8px 24px rgba(11, 27, 58, 0.08);
  --cat-shadow-lg: 0 2px 4px rgba(11, 27, 58, 0.06), 0 16px 40px rgba(11, 27, 58, 0.14);
  --cat-halo: 0 0 0 4px rgba(29, 111, 216, 0.15);
}
</style>

<style scoped>
.catalogo-page {
  --bar-h: 76px;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  overflow-x: hidden;
  background: var(--cat-bg);
  color: var(--cat-text);
  font-family: 'Geist', 'Segoe UI', system-ui, sans-serif;
  font-size: 16px;
  line-height: 1.5;
}
.catalogo-page.has-bar { padding-bottom: calc(var(--bar-h) + env(safe-area-inset-bottom)); }
.catalogo-page *, .catalogo-page *::before, .catalogo-page *::after { box-sizing: border-box; }
.catalogo-page :focus-visible { outline: 3px solid var(--cat-brand); outline-offset: 2px; }
.catalogo-page button, .catalogo-page input { font-family: inherit; }

/* Hero */
.hero {
  position: relative; overflow: hidden; color: #fff;
  padding: 24px 16px 96px; border-radius: 0 0 32px 32px;
  background: linear-gradient(135deg, var(--cat-navy) 0%, var(--cat-navy-2) 100%);
}
.hero-glow { position: absolute; border-radius: 50%; filter: blur(60px); pointer-events: none; }
.hero-glow-a { width: 320px; height: 320px; top: -120px; right: -80px; background: rgba(25, 181, 254, 0.35); }
.hero-glow-b { width: 240px; height: 240px; bottom: -100px; left: -60px; background: rgba(29, 111, 216, 0.5); }
.hero-inner { position: relative; max-width: 1120px; margin: 0 auto; display: flex; flex-direction: column; gap: 14px; animation: rise 0.5s ease both; }
.brand { display: flex; align-items: center; gap: 12px; min-width: 0; }
.brand-logo { width: 48px; height: 48px; flex-shrink: 0; border-radius: 12px; object-fit: contain; background: #fff; box-shadow: var(--cat-shadow); }
.brand-iniciales { display: grid; place-items: center; color: #fff; font-weight: 700; font-size: 18px; background: var(--cat-brand-gradient); }
.brand-name { font-size: 18px; font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hero-title { margin: 8px 0 0; font-size: clamp(1.6rem, 4vw, 2.4rem); font-weight: 700; line-height: 1.15; letter-spacing: -0.02em; }
.hero-sub { margin: 0; max-width: 60ch; color: #d3def2; font-size: 16px; }
.steps { list-style: none; margin: 6px 0 0; padding: 0; display: grid; grid-template-columns: 1fr; gap: 10px; }
.steps li { display: flex; align-items: center; gap: 12px; padding: 10px 14px; border-radius: 12px; background: rgba(255, 255, 255, 0.1); border: 1px solid rgba(255, 255, 255, 0.16); font-size: 15px; backdrop-filter: blur(4px); }
.steps b { display: inline-grid; place-items: center; width: 22px; height: 22px; margin-right: 4px; border-radius: 50%; background: #fff; color: var(--cat-navy); font-size: 13px; }
.step-ico { display: grid; place-items: center; width: 36px; height: 36px; flex-shrink: 0; border-radius: 10px; background: var(--cat-brand-gradient); }
.atiende { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; margin-top: 4px; }
.atiende-chip { display: inline-flex; align-items: center; gap: 8px; min-height: 44px; padding: 0 16px; border-radius: 999px; background: rgba(255, 255, 255, 0.14); border: 1px solid rgba(255, 255, 255, 0.22); font-size: 15px; font-weight: 600; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }

.btn-whatsapp {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px; flex-shrink: 0;
  min-height: 44px; padding: 0 18px; border-radius: 999px; text-decoration: none;
  background: #128c4a; color: #fff; font-size: 15px; font-weight: 700;
  transition: background 0.18s ease, transform 0.12s ease;
}
.btn-whatsapp:hover { background: #0f7a40; }
.btn-whatsapp:active { transform: scale(0.97); }
.btn-whatsapp.btn-block { width: 100%; margin-top: 20px; }

/* Contenedor principal */
.catalogo-main { position: relative; flex: 1; width: 100%; max-width: 1120px; margin: -64px auto 0; padding: 0 16px 40px; }
.layout { display: block; }
.fade-in { animation: rise 0.45s ease both; }

/* Estados */
.state-card {
  max-width: 560px; margin: 0 auto; padding: 36px 20px; text-align: center;
  background: var(--cat-surface); border: 1px solid var(--cat-border); border-radius: var(--cat-radius-card);
  box-shadow: var(--cat-shadow); color: var(--cat-muted);
}
.state-card h2 { margin: 0 0 8px; color: var(--cat-text); font-size: 22px; font-weight: 700; line-height: 1.25; }
.state-card p { margin: 0; }
.state-icon { display: grid; place-items: center; width: 64px; height: 64px; margin: 0 auto 14px; border-radius: 50%; background: var(--cat-surface-2); color: var(--cat-brand); }
.state-card .btn-primary { margin-top: 20px; }

.confirmation .check {
  width: 80px; height: 80px; margin: 0 auto 16px; display: grid; place-items: center;
  border-radius: 50%; color: #fff; background: var(--cat-success); box-shadow: 0 0 0 10px var(--cat-success-bg);
  animation: pop-in 0.5s cubic-bezier(0.2, 1.4, 0.4, 1) both;
}
.check-path { stroke-dasharray: 30; stroke-dashoffset: 30; animation: draw 0.45s 0.3s ease forwards; }
.codigo-label { margin: 16px 0 6px !important; font-size: 14px; }
.codigo { margin: 0 0 20px !important; padding: 12px 16px; border-radius: var(--cat-radius-input); background: var(--cat-surface-2); border: 1px dashed var(--cat-border-strong); color: var(--cat-brand-text); font-size: 28px; font-weight: 700; letter-spacing: 2px; word-break: break-all; }
.confirm-resumen { text-align: left; margin: 0 0 20px; padding: 16px; background: var(--cat-bg); border-radius: var(--cat-radius-input); }
.next-steps { text-align: left; padding: 16px; border: 1px solid var(--cat-border); border-radius: var(--cat-radius-input); }
.next-steps h3 { margin: 0 0 4px; color: var(--cat-text); font-size: 17px; }

/* Pestañas */
.campana-tabs {
  display: flex; gap: 8px; margin: 0 -16px; padding: 4px 16px 10px;
  overflow-x: auto; scrollbar-width: none; scroll-snap-type: x proximity;
}
.campana-tabs::-webkit-scrollbar { display: none; }
.campana-tab {
  display: inline-flex; align-items: center; gap: 8px; flex-shrink: 0; scroll-snap-align: start;
  min-height: 44px; padding: 0 16px; border: 1px solid var(--cat-border); border-radius: 999px; cursor: pointer;
  background: var(--cat-surface); color: var(--cat-text); font-size: 15px; font-weight: 600; white-space: nowrap;
  box-shadow: var(--cat-shadow-sm); transition: border-color 0.18s ease, transform 0.12s ease, box-shadow 0.18s ease;
}
.campana-tab:hover { border-color: var(--cat-brand); }
.campana-tab:active { transform: scale(0.97); }
.campana-tab .count { min-width: 24px; padding: 1px 8px; border-radius: 999px; background: var(--cat-surface-2); color: var(--cat-brand-text); font-size: 13px; text-align: center; }
.campana-tab.active { color: #fff; border-color: transparent; background: var(--cat-brand-gradient); }
.campana-tab.active .count { background: rgba(255, 255, 255, 0.28); color: #fff; }

.campana-title { margin: 20px 0 6px; font-size: 22px; font-weight: 700; line-height: 1.25; }
.campana-desc { margin: 0 0 6px; color: var(--cat-muted); font-size: 16px; }

/* Tarjetas */
.kit-list { list-style: none; margin: 16px 0 0; padding: 0; display: grid; grid-template-columns: 1fr; gap: 16px; }
.kit-card {
  position: relative; display: flex; flex-direction: column; overflow: hidden; min-width: 0;
  background: var(--cat-surface); border: 2px solid var(--cat-border); border-radius: var(--cat-radius-card);
  box-shadow: var(--cat-shadow-sm); transition: transform 0.2s ease, box-shadow 0.2s ease, border-color 0.2s ease;
  animation: rise 0.45s ease both;
}
.kit-card:hover { transform: translateY(-3px); box-shadow: var(--cat-shadow-lg); }
.kit-card.is-selected { border-color: var(--cat-brand); }
.kit-card.is-soldout .kit-media { filter: grayscale(1); opacity: 0.7; }
.kit-media { position: relative; aspect-ratio: 4 / 3; background: var(--cat-surface-2); }
.kit-img { width: 100%; height: 100%; object-fit: cover; display: block; }
.kit-img-empty { width: 100%; height: 100%; display: grid; place-items: center; color: var(--cat-brand); background: linear-gradient(135deg, #e4eefc 0%, #d3ecfb 100%); }
.kit-campana-tag {
  position: absolute; top: 12px; left: 12px; max-width: calc(100% - 64px); padding: 4px 12px; overflow: hidden;
  border-radius: 999px; background: rgba(255, 255, 255, 0.94); color: var(--cat-brand-text); box-shadow: var(--cat-shadow-sm);
  font-size: 13px; font-weight: 600; text-overflow: ellipsis; white-space: nowrap;
}
.kit-check { position: absolute; top: 10px; right: 10px; display: grid; place-items: center; width: 30px; height: 30px; border-radius: 50%; color: #fff; background: var(--cat-brand-gradient); box-shadow: var(--cat-shadow); animation: pop-in 0.3s ease both; }
.kit-body { display: flex; flex-direction: column; align-items: flex-start; gap: 10px; flex: 1; padding: 16px; }
.kit-name { margin: 0; font-size: 18px; font-weight: 700; line-height: 1.3; }
.kit-desc {
  margin: 0; color: var(--cat-muted); font-size: 15px;
  display: -webkit-box; -webkit-line-clamp: 2; line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
}
.kit-price-block { display: flex; flex-direction: column; gap: 0; }
.kit-price { margin: 0; color: var(--cat-brand); font-size: 28px; font-weight: 700; line-height: 1.15; }
.kit-price small { font-size: 14px; font-weight: 600; }
.kit-price-label { color: var(--cat-muted); font-size: 13px; }

.stock-badge { display: inline-flex; align-items: center; gap: 8px; padding: 3px 12px; border-radius: 999px; font-size: 13px; font-weight: 600; }
.stock-badge i { width: 8px; height: 8px; border-radius: 50%; background: currentColor; }
.stock-ok { color: var(--cat-success-text); background: var(--cat-success-bg); }
.stock-low { color: var(--cat-warning-text); background: var(--cat-warning-bg); }
.stock-out { color: #4b5873; background: #e9edf5; }

.kit-action { width: 100%; margin-top: auto; padding-top: 6px; }
.btn-add {
  display: inline-flex; align-items: center; justify-content: center; gap: 8px; width: 100%; min-height: 48px;
  border: 0; border-radius: var(--cat-radius-input); cursor: pointer;
  background: var(--cat-brand-gradient); color: #fff; font-size: 16px; font-weight: 700;
  transition: filter 0.18s ease, transform 0.12s ease;
}
.btn-add:hover:not(:disabled) { filter: brightness(1.06); }
.btn-add:active:not(:disabled) { transform: scale(0.98); }
.btn-add:disabled { background: #e9edf5; color: #6b7893; cursor: not-allowed; }

.qty { display: flex; align-items: center; width: 100%; border: 2px solid var(--cat-brand); border-radius: var(--cat-radius-input); overflow: hidden; background: var(--cat-surface); }
.qty button {
  display: grid; place-items: center; width: 56px; min-height: 44px; height: 48px; border: 0; cursor: pointer; flex-shrink: 0;
  background: var(--cat-surface-2); color: var(--cat-brand-text); transition: background 0.18s ease, transform 0.12s ease;
}
.qty button:hover:not(:disabled) { background: #dce8fa; }
.qty button:active:not(:disabled) { transform: scale(0.94); }
.qty button:disabled { opacity: 0.4; cursor: not-allowed; }
.qty input { flex: 1; min-width: 0; height: 48px; text-align: center; border: 0; background: transparent; color: var(--cat-text); font-size: 18px; font-weight: 700; }

/* Formulario */
.request-card {
  margin-top: 28px; padding: 20px 16px; display: flex; flex-direction: column; gap: 22px;
  background: var(--cat-surface); border: 1px solid var(--cat-border); border-radius: var(--cat-radius-card); box-shadow: var(--cat-shadow);
  scroll-margin-top: 16px;
}
.request-card h2 { margin: 0; font-size: 24px; font-weight: 700; }
.request-sub { margin: -16px 0 0; color: var(--cat-muted); font-size: 15px; }
.form-group { display: flex; flex-direction: column; gap: 14px; margin: 0; padding: 0; border: 0; min-width: 0; }
.form-group legend { display: flex; align-items: center; gap: 10px; padding: 0 0 12px; color: var(--cat-text); font-size: 17px; font-weight: 700; }
.num { display: inline-grid; place-items: center; width: 28px; height: 28px; border-radius: 50%; background: var(--cat-brand-gradient); color: #fff; font-size: 14px; font-weight: 700; }

.field { display: flex; flex-direction: column; gap: 6px; font-size: 14px; font-weight: 600; }
.field > span em { color: var(--cat-muted); font-style: normal; font-weight: 400; }
.input-wrap { position: relative; display: block; }
.input-ico { position: absolute; top: 50%; left: 14px; transform: translateY(-50%); color: var(--cat-muted); pointer-events: none; }
.field input {
  width: 100%; min-height: 48px; padding: 0 14px 0 42px; border-radius: var(--cat-radius-input); font-size: 16px; font-weight: 400;
  border: 1px solid var(--cat-border-strong); background: var(--cat-surface); color: var(--cat-text);
  transition: border-color 0.18s ease, box-shadow 0.18s ease;
}
.field input:focus-visible { border-color: var(--cat-brand); outline: none; box-shadow: var(--cat-halo); }
.field input[aria-invalid='true'] { border-color: var(--cat-danger); }
.field-error { color: var(--cat-danger); font-size: 13px; font-weight: 500; }
.items-error { margin: 12px 0 0; }

/* PhoneInput (compartido): se integra al estilo de los inputs desde aquí */
.request-card :deep(.phone-input) {
  min-height: 48px; height: 48px; border-color: var(--cat-border-strong); border-radius: var(--cat-radius-input);
  background: var(--cat-surface); color: var(--cat-text);
}
.request-card :deep(.phone-input:focus-within) { border-color: var(--cat-brand); box-shadow: var(--cat-halo); }
.request-card :deep(.phone-input.is-invalid) { border-color: var(--cat-danger); }
.request-card :deep(.phone-country-button) { border-right-color: var(--cat-border); border-radius: 11px 0 0 11px; background: var(--cat-surface-2); color: var(--cat-text); font-size: 15px; }
.request-card :deep(.phone-number) { color: var(--cat-text); font-size: 16px; }
.request-card :deep(.phone-number::placeholder) { color: #7a88a6; }
.request-card :deep(.phone-country-menu) { border-color: var(--cat-border); border-radius: var(--cat-radius-input); box-shadow: var(--cat-shadow-lg); }
.request-card :deep(.phone-country-search) { min-height: 44px; font-size: 16px; border-color: var(--cat-border-strong); }
.request-card :deep(.phone-country-option) { min-height: 44px; font-size: 15px; }
.request-card :deep(.phone-country-option:hover), .request-card :deep(.phone-country-option.is-active) { background: var(--cat-surface-2); }
.request-card :deep(.phone-country-option-code), .request-card :deep(.phone-country-empty) { color: var(--cat-muted); }

.submit-error {
  margin: 0; padding: 12px 14px; border-radius: var(--cat-radius-input); font-size: 15px;
  color: var(--cat-danger); background: var(--cat-danger-bg); border: 1px solid #f5b7b7;
}
.recaptcha-box { display: flex; justify-content: center; overflow: hidden; }
.recaptcha-widget { display: flex; justify-content: center; width: 304px; max-width: 100%; }

.btn-primary {
  display: inline-flex; align-items: center; justify-content: center; gap: 10px;
  min-height: 48px; padding: 0 24px; border: 0; border-radius: var(--cat-radius-input); cursor: pointer;
  color: #fff; font-size: 16px; font-weight: 700; background: var(--cat-brand-gradient);
  box-shadow: 0 4px 14px rgba(29, 111, 216, 0.3); transition: filter 0.18s ease, transform 0.12s ease, box-shadow 0.18s ease;
}
.btn-primary:hover:not(:disabled) { filter: brightness(1.06); box-shadow: 0 6px 18px rgba(29, 111, 216, 0.38); }
.btn-primary:active:not(:disabled) { transform: scale(0.98); }
.btn-primary:disabled { background: #e9edf5; color: #6b7893; box-shadow: none; cursor: not-allowed; }
.btn-lg { min-height: 56px; font-size: 18px; }
.btn-block { width: 100%; }
.secure-note { display: flex; align-items: center; justify-content: center; gap: 8px; margin: -8px 0 0; color: var(--cat-muted); font-size: 14px; text-align: center; }
.spinner { width: 20px; height: 20px; border: 3px solid rgba(255, 255, 255, 0.4); border-top-color: #fff; border-radius: 50%; animation: spin 0.8s linear infinite; }

/* Resumen */
.resumen-lista { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.resumen-lista li { display: flex; justify-content: space-between; gap: 12px; font-size: 15px; color: var(--cat-text); }
.r-name { min-width: 0; overflow-wrap: anywhere; }
.r-sub { flex-shrink: 0; font-weight: 600; }
.r-total { display: flex; justify-content: space-between; align-items: baseline; gap: 12px; padding-top: 12px; margin-top: 4px; border-top: 1px solid var(--cat-border); font-size: 15px; color: var(--cat-muted); }
.r-total strong, .resumen-lista .r-total span:last-child { color: var(--cat-brand); font-size: 26px; font-weight: 700; display: inline-block; }
.resumen-lista .r-total { color: var(--cat-text); }
.resumen-vacio { margin: 0; color: var(--cat-muted); font-size: 15px; }

.col-side { display: none; }
.summary-bar {
  position: fixed; left: 0; right: 0; bottom: 0; z-index: 20; display: flex; align-items: center; justify-content: space-between; gap: 12px;
  min-height: var(--bar-h); padding: 10px 16px calc(10px + env(safe-area-inset-bottom));
  background: rgba(255, 255, 255, 0.85); backdrop-filter: blur(14px); -webkit-backdrop-filter: blur(14px);
  border-top: 1px solid var(--cat-border); box-shadow: 0 -8px 24px rgba(11, 27, 58, 0.1);
}
.bar-text { margin: 0; display: flex; flex-direction: column; font-size: 14px; color: var(--cat-muted); line-height: 1.3; }
.bar-text strong { color: var(--cat-text); font-size: 19px; display: inline-block; }

/* Confianza y pie */
.trust { padding: 8px 16px 32px; }
.trust ul { list-style: none; max-width: 1120px; margin: 0 auto; padding: 0; display: grid; grid-template-columns: 1fr; gap: 12px; }
.trust li { display: flex; align-items: center; gap: 12px; padding: 14px 16px; border-radius: var(--cat-radius-card); background: var(--cat-surface); border: 1px solid var(--cat-border); box-shadow: var(--cat-shadow-sm); font-size: 15px; font-weight: 600; }
.trust li svg { flex-shrink: 0; color: var(--cat-brand); }
.catalogo-footer { padding: 0 16px 28px; text-align: center; color: var(--cat-muted); font-size: 13px; }
.catalogo-footer p { margin: 0; }
.has-bar .catalogo-footer { display: none; }

/* Esqueletos */
.sk, .sk-dark { display: block; border-radius: 8px; background: linear-gradient(90deg, #eaeff8 25%, #f6f8fc 50%, #eaeff8 75%); background-size: 200% 100%; animation: shimmer 1.4s infinite; }
.sk-dark { background: linear-gradient(90deg, rgba(255, 255, 255, 0.12) 25%, rgba(255, 255, 255, 0.24) 50%, rgba(255, 255, 255, 0.12) 75%); background-size: 200% 100%; }
.sk-line { height: 14px; max-width: 100%; }
.sk-block { height: 48px; width: 100%; border-radius: var(--cat-radius-input); }
.w-100 { width: 100px; } .w-160 { width: 160px; } .w-240 { width: 240px; }
.h-20 { height: 20px; } .h-28 { height: 28px; }
.kit-media.sk { border-radius: 0; }

/* Animaciones */
.pop-enter-active, .pop-leave-active { transition: transform 0.18s ease, opacity 0.18s ease; }
.pop-enter-from, .pop-leave-to { opacity: 0; transform: translateY(6px) scale(0.96); }
@keyframes rise { from { opacity: 0; transform: translateY(8px); } to { opacity: 1; transform: none; } }
@keyframes pop-in { from { opacity: 0; transform: scale(0.5); } to { opacity: 1; transform: scale(1); } }
@keyframes draw { to { stroke-dashoffset: 0; } }
@keyframes spin { to { transform: rotate(360deg); } }
@keyframes shimmer { to { background-position: -200% 0; } }

@media (prefers-reduced-motion: reduce) {
  .catalogo-page *, .catalogo-page *::before, .catalogo-page *::after {
    transition-duration: 0.01ms !important; animation-duration: 0.01ms !important; animation-iteration-count: 1 !important;
  }
  .kit-card:hover { transform: none; }
}

@media (min-width: 640px) {
  .hero { padding: 32px 24px 104px; border-radius: 0 0 40px 40px; }
  .catalogo-main { padding-left: 24px; padding-right: 24px; }
  .campana-tabs { margin-left: 0; margin-right: 0; padding-left: 0; padding-right: 0; }
  .steps { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .kit-list { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .request-card { padding: 28px; }
  .trust ul { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}

@media (min-width: 1024px) {
  .catalogo-page.has-bar { padding-bottom: 0; }
  .layout { display: grid; grid-template-columns: minmax(0, 1fr) 340px; gap: 32px; align-items: start; }
  .col-side { display: block; position: sticky; top: 16px; padding-top: 4px; }
  .resumen-card {
    display: flex; flex-direction: column; gap: 16px; padding: 20px;
    background: var(--cat-surface); border: 1px solid var(--cat-border); border-radius: var(--cat-radius-card); box-shadow: var(--cat-shadow);
  }
  .resumen-card h2 { margin: 0; font-size: 20px; font-weight: 700; }
  .summary-bar { display: none; }
  .has-bar .catalogo-footer { display: block; }
}

@media (min-width: 1200px) {
  .kit-list { grid-template-columns: repeat(3, minmax(0, 1fr)); }
}
</style>
