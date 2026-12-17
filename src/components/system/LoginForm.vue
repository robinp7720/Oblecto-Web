<template>
  <div class="login-controls">
    <form
      class="login-form"
      @submit.prevent="submit"
    >
      <label>
        Username
        <input
          v-model="credentials.username"
          type="text"
          autocomplete="username"
          autocapitalize="off"
          spellcheck="false"
        >
      </label>
      <div class="password-field">
        <label for="login-password">Password</label>
        <input
          id="login-password"
          v-model="credentials.password"
          :type="passwordVisible ? 'text' : 'password'"
          autocomplete="current-password"
          autocapitalize="off"
          spellcheck="false"
        >
        <button
          type="button"
          class="password-toggle"
          :aria-label="passwordVisible ? 'Hide password' : 'Show password'"
          @click="passwordVisible = !passwordVisible"
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            aria-hidden="true"
          >
            <path d="M2 12Q12 -4 22 12Q12 28 2 12Z" />
            <circle
              cx="12"
              cy="12"
              r="3"
            />
            <path
              v-if="passwordVisible"
              d="M3 3l18 18"
            />
          </svg>
        </button>
      </div>

      <slot />

      <button
        class="sign-in"
        type="submit"
        :disabled="loggingIn || editingHost"
        :aria-busy="loggingIn"
      >
        <FontAwesomeIcon
          v-if="loggingIn"
          icon="sync"
          spin
        />
        {{ loggingIn ? 'Signing in…' : 'Sign in' }}
      </button>
    </form>

    <div class="server-address">
      <form
        v-if="editingHost"
        class="server-editor"
        @submit.prevent="saveHost"
        @keydown.esc.prevent="closeEditor"
      >
        <label>
          Server address
          <input
            ref="hostInput"
            v-model.trim="draftHost"
            type="text"
            inputmode="url"
            autocomplete="off"
            autocapitalize="off"
            spellcheck="false"
            required
          >
        </label>
        <button
          type="button"
          @click="closeEditor"
        >
          Cancel
        </button>
        <button
          type="submit"
          :disabled="!draftHost"
        >
          Save
        </button>
      </form>
      <div
        v-else
        class="server-summary"
      >
        <svg
          width="18"
          height="18"
          viewBox="0 0 24 24"
          aria-hidden="true"
        >
          <path d="M4 3h16q2 0 2 2v3q0 2-2 2H4q-2 0-2-2V5q0-2 2-2Zm0 11h16q2 0 2 2v3q0 2-2 2H4q-2 0-2-2v-3q0-2 2-2ZM6 6.5h2M6 17.5h2" />
        </svg>
        <span>{{ serverName }}</span>
        <button
          ref="changeButton"
          type="button"
          aria-label="Change server address"
          :disabled="loggingIn"
          @click="editHost"
        >
          Change
        </button>
      </div>
    </div>
  </div>
</template>

<script setup>
import { computed, nextTick, reactive, ref } from 'vue'
import FontAwesomeIcon from '@/components/system/FontAwesomeIcon.vue'

const props = defineProps({
  host: { type: String, required: true },
  loggingIn: Boolean
})
const emit = defineEmits(['sign-in', 'change-server'])

const credentials = reactive({
  username: '',
  password: ''
})

const passwordVisible = ref(false)
const editingHost = ref(false)
const draftHost = ref('')
const hostInput = ref(null)
const changeButton = ref(null)
const serverName = computed(() => {
  try {
    const url = new URL(props.host, window.location.href)
    return url.host + url.pathname.replace(/\/$/, '')
  } catch {
    return props.host
  }
})

function submit () {
  passwordVisible.value = false
  emit('sign-in', { ...credentials })
}

async function editHost () {
  draftHost.value = props.host
  editingHost.value = true
  await nextTick()
  hostInput.value?.focus()
  hostInput.value?.select()
}

async function closeEditor () {
  editingHost.value = false
  await nextTick()
  changeButton.value?.focus()
}

function saveHost () {
  if (!draftHost.value) return
  closeEditor()
  if (props.host === draftHost.value) return

  credentials.password = ''
  passwordVisible.value = false
  emit('change-server', draftHost.value)
}
</script>

<style scoped lang="sass">
.login-controls, .login-form
  display: grid
  grid-template-columns: minmax(0, 1fr)
  gap: 20px

.login-controls
  label, .password-field
    display: grid
    gap: 9px
    font-size: 0.9375rem
    font-weight: 600
    color: #dedede

  input
    width: 100%
    min-width: 0
    height: 48px
    padding: 0 12px
    font-size: 1rem
    background: #222
    border: 1px solid #676767
    border-radius: var(--radius-md)
    transition: border-color var(--motion-fast)

    &:focus
      border-color: var(--color-brand-turquoise)
      box-shadow: none
      outline: 2px solid rgba(104, 224, 220, 0.27)
      outline-offset: 1px

  button:focus-visible
    outline-color: var(--color-brand-turquoise)

  .password-toggle svg, .server-summary svg
    flex: none
    fill: none
    stroke: currentColor
    stroke-width: 1.7

.password-field
  position: relative

  input
    padding-right: 48px

.password-toggle, .server-address button
  padding: 0
  border: none
  background: none
  color: var(--color-text-muted)
  cursor: pointer
  transition: color var(--motion-fast)

  &:hover, &:focus-visible
    color: var(--color-text)

.password-toggle
  position: absolute
  right: 0
  bottom: 0
  display: grid
  place-items: center
  width: 48px
  height: 48px
  outline-offset: -5px

.sign-in
  display: flex
  align-items: center
  justify-content: center
  gap: 8px
  min-height: 50px
  margin-top: 6px
  border-radius: var(--radius-md)
  border: none
  background: var(--color-brand-coral)
  color: var(--color-bg-1)
  font-size: 1rem
  font-weight: 700
  cursor: pointer
  transition: filter var(--motion-fast)

  &:hover:enabled
    filter: brightness(1.1)

  &:disabled
    opacity: 0.7
    cursor: default

  &[aria-busy="true"]
    cursor: progress

.server-address
  border-top: 1px solid var(--color-border)
  padding-top: 8px
  margin-top: 4px
  color: var(--color-text-muted)
  font-size: 0.875rem

  button
    min-width: var(--control-size)
    min-height: var(--control-size)
    font: inherit
    font-weight: 600
    color: var(--color-brand-turquoise)

    &:disabled
      opacity: 0.6
      cursor: default

.server-summary
  display: flex
  align-items: center
  gap: 10px

  span
    overflow-wrap: anywhere

  button
    flex: none
    margin-left: auto

.server-editor
  display: grid
  grid-template-columns: 1fr auto auto
  gap: 4px 20px
  padding-top: 12px

  label
    grid-column: 1 / -1

  button[type="button"]
    grid-column: 2
    color: var(--color-text-muted)

@media (max-height: 550px)
  .login-controls, .login-form
    gap: 14px
</style>
