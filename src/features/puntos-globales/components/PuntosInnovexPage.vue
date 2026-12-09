<script setup lang="ts">
import { computed, onMounted, shallowRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import ApiErrorState from '@/components/shared/ApiErrorState.vue'
import { usePuntosGlobalesApi } from '../composables/usePuntosGlobalesApi'

const { t } = useI18n()
const {
  config,
  isLoading,
  isSaving,
  errorMessage,
  successMessage,
  fetchConfig,
  saveConfig,
} = usePuntosGlobalesApi()

const puntos = shallowRef('')
const activo = shallowRef(false)
const validationMessage = shallowRef('')

const pointsAreValid = computed(() => {
  if (!/^\d+$/.test(puntos.value)) {
    return false
  }

  const value = Number(puntos.value)
  return Number.isSafeInteger(value) && value >= 0
})

watch(config, (value) => {
  if (!value) {
    return
  }

  puntos.value = String(value.puntos_por_referido_confirmado)
  activo.value = value.activo
})

const save = async () => {
  validationMessage.value = ''

  if (!pointsAreValid.value) {
    validationMessage.value = t(puntos.value.length === 0 ? 'globalPoints.pointsRequired' : 'globalPoints.pointsInvalid')
    return
  }

  await saveConfig({
    puntos_por_referido_confirmado: Number(puntos.value),
    activo: activo.value,
  })
}

const retry = () => config.value ? save() : fetchConfig()

onMounted(() => {
  void fetchConfig()
})
</script>

<template>
  <div class="page-body global-points-page">
    <header class="global-points-page__header">
      <div>
        <p class="global-points-page__eyebrow">{{ t('globalPoints.breadcrumb') }}</p>
        <h1 class="global-points-page__title">{{ t('globalPoints.title') }}</h1>
        <p class="global-points-page__subtitle">{{ t('globalPoints.subtitle') }}</p>
      </div>
    </header>

    <ApiErrorState
      v-if="errorMessage"
      :message="errorMessage"
      :retrying="isLoading || isSaving"
      @retry="retry"
    />

    <div v-if="successMessage" class="global-points-page__success" role="status" aria-live="polite">
      {{ successMessage }}
    </div>

    <section class="global-points-card" aria-labelledby="global-points-card-title">
      <div class="global-points-card__heading">
        <div>
          <h2 id="global-points-card-title">{{ t('globalPoints.configurationTitle') }}</h2>
          <p>{{ t('globalPoints.configurationDescription') }}</p>
        </div>
      </div>

      <div v-if="isLoading && !config" class="global-points-page__loading" role="status" aria-live="polite">
        <span class="global-points-page__spinner" aria-hidden="true" />
        {{ t('globalPoints.loading') }}
      </div>

      <form v-else-if="config" class="global-points-form" @submit.prevent="save">
        <div class="global-points-form__field">
          <label for="points-per-referral">{{ t('globalPoints.pointsLabel') }}</label>
          <input
            id="points-per-referral"
            v-model="puntos"
            type="text"
            inputmode="numeric"
            :aria-invalid="Boolean(validationMessage)"
            :aria-describedby="validationMessage ? 'points-validation' : 'points-help'"
            :disabled="isSaving"
          />
          <small v-if="validationMessage" id="points-validation" class="global-points-form__validation" role="alert">
            {{ validationMessage }}
          </small>
          <small v-else id="points-help">{{ t('globalPoints.pointsHelp') }}</small>
        </div>

        <label class="global-points-switch">
          <input v-model="activo" type="checkbox" role="switch" :disabled="isSaving" />
          <span class="global-points-switch__body">
            <strong>{{ t('globalPoints.activeLabel') }}</strong>
            <small>{{ t('globalPoints.activeHelp') }}</small>
          </span>
          <span class="global-points-switch__track" aria-hidden="true">
            <span />
          </span>
        </label>

        <p class="global-points-form__note">{{ t('globalPoints.helpText') }}</p>

        <div class="global-points-form__actions">
          <button type="submit" :disabled="isSaving || isLoading">
            {{ isSaving ? t('globalPoints.saving') : t('globalPoints.save') }}
          </button>
        </div>
      </form>
    </section>
  </div>
</template>

<style scoped>
.global-points-page {
  display: grid;
  align-content: start;
  gap: 20px;
}

.global-points-page__header {
  display: flex;
  justify-content: space-between;
  align-items: flex-start;
}

.global-points-page__eyebrow {
  margin: 0 0 6px;
  color: #3974a8;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.global-points-page__title {
  margin: 0;
  color: #15263d;
  font-size: clamp(24px, 3vw, 32px);
}

.global-points-page__subtitle {
  margin: 7px 0 0;
  color: #64748b;
  font-size: 14px;
}

.global-points-card {
  overflow: hidden;
  border: 1px solid #e1e8f0;
  border-radius: 16px;
  background: #fff;
  box-shadow: 0 8px 24px rgba(20, 42, 70, 0.05);
}

.global-points-card__heading {
  padding: 20px 24px;
  border-bottom: 1px solid #edf1f5;
}

.global-points-card__heading h2 {
  margin: 0;
  color: #1c2d44;
  font-size: 17px;
}

.global-points-card__heading p {
  margin: 5px 0 0;
  color: #718096;
  font-size: 13px;
}

.global-points-form {
  display: grid;
  gap: 24px;
  padding: 24px;
}

.global-points-form__field {
  display: grid;
  max-width: 460px;
  gap: 7px;
}

.global-points-form__field label,
.global-points-switch strong {
  color: #25364d;
  font-size: 14px;
  font-weight: 650;
}

.global-points-form__field input {
  width: 100%;
  box-sizing: border-box;
  border: 1px solid #cfd9e5;
  border-radius: 9px;
  padding: 11px 12px;
  color: #172b45;
  font: inherit;
}

.global-points-form__field input:focus-visible {
  outline: 2px solid #3b82c4;
  outline-offset: 2px;
}

.global-points-form__field small,
.global-points-switch small {
  color: #718096;
  font-size: 12px;
  line-height: 1.5;
}

.global-points-form__field .global-points-form__validation {
  color: #b42318;
}

.global-points-switch {
  display: flex;
  align-items: center;
  gap: 14px;
  width: fit-content;
  cursor: pointer;
}

.global-points-switch input {
  position: absolute;
  width: 1px;
  height: 1px;
  opacity: 0;
}

.global-points-switch__body {
  display: grid;
  gap: 3px;
}

.global-points-switch__track {
  display: flex;
  align-items: center;
  width: 42px;
  height: 24px;
  flex: 0 0 auto;
  border-radius: 999px;
  padding: 3px;
  background: #aab6c4;
  transition: background-color 150ms ease;
}

.global-points-switch__track span {
  width: 18px;
  height: 18px;
  border-radius: 50%;
  background: #fff;
  box-shadow: 0 1px 3px rgba(15, 23, 42, 0.25);
  transition: transform 150ms ease;
}

.global-points-switch input:checked + .global-points-switch__body + .global-points-switch__track {
  background: #23845b;
}

.global-points-switch input:checked + .global-points-switch__body + .global-points-switch__track span {
  transform: translateX(18px);
}

.global-points-switch input:focus-visible + .global-points-switch__body + .global-points-switch__track {
  outline: 2px solid #3b82c4;
  outline-offset: 3px;
}

.global-points-form__note {
  margin: 0;
  border-left: 3px solid #3b82c4;
  padding: 10px 13px;
  background: #f2f7fc;
  color: #40566f;
  font-size: 13px;
  line-height: 1.55;
}

.global-points-form__actions {
  display: flex;
  justify-content: flex-end;
  border-top: 1px solid #edf1f5;
  padding-top: 18px;
}

.global-points-form__actions button {
  border: 0;
  border-radius: 9px;
  padding: 11px 18px;
  background: #1a3a5c;
  color: #fff;
  font: inherit;
  font-size: 14px;
  font-weight: 650;
  cursor: pointer;
}

.global-points-form__actions button:disabled {
  cursor: wait;
  opacity: 0.6;
}

.global-points-page__loading {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 10px;
  min-height: 170px;
  color: #64748b;
  font-size: 14px;
}

.global-points-page__spinner {
  width: 18px;
  height: 18px;
  border: 2px solid #d5e0eb;
  border-top-color: #3478b6;
  border-radius: 50%;
  animation: global-points-spin 700ms linear infinite;
}

.global-points-page__success {
  border: 1px solid #b7dfc8;
  border-radius: 9px;
  padding: 12px 15px;
  background: #f0faf4;
  color: #246b43;
  font-size: 14px;
}

@keyframes global-points-spin {
  to { transform: rotate(360deg); }
}

@media (max-width: 600px) {
  .global-points-card__heading,
  .global-points-form {
    padding: 18px;
  }

  .global-points-switch {
    align-items: flex-start;
    width: 100%;
  }

  .global-points-switch__track {
    margin-left: auto;
  }
}

@media (prefers-reduced-motion: reduce) {
  .global-points-page__spinner {
    animation-duration: 1800ms;
  }

  .global-points-switch__track,
  .global-points-switch__track span {
    transition: none;
  }
}
</style>
