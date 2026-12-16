<script setup lang="ts">
import { nextTick, ref, watch } from 'vue'
import { confirmState } from '../notify'

const dialog = ref<HTMLDialogElement>()
const confirmBtn = ref<HTMLButtonElement>()

watch(
  () => confirmState.current,
  async (req) => {
    await nextTick()
    if (req && !dialog.value?.open) {
      dialog.value?.showModal()
      confirmBtn.value?.focus()
    } else if (!req && dialog.value?.open) dialog.value.close()
  },
)

function answer(ok: boolean) {
  confirmState.current?.resolve(ok)
}
</script>

<template>
  <dialog ref="dialog" class="confirm" aria-labelledby="confirm-title" aria-describedby="confirm-body" @cancel.prevent="answer(false)">
    <template v-if="confirmState.current">
      <h2 id="confirm-title">{{ confirmState.current.title }}</h2>
      <p id="confirm-body">{{ confirmState.current.body }}</p>
      <div class="actions">
        <button type="button" class="btn" @click="answer(false)">Cancel</button>
        <button ref="confirmBtn" type="button" class="btn" :class="confirmState.current.danger ? 'danger' : 'primary'" @click="answer(true)">
          {{ confirmState.current.confirmLabel }}
        </button>
      </div>
    </template>
  </dialog>
</template>

<style scoped>
.confirm {
  border: none;
  border-radius: 14px;
  padding: 20px;
  width: min(440px, calc(100vw - 32px));
  background: var(--surface);
  color: var(--text);
  box-shadow: var(--shadow-lg);
}
.confirm::backdrop {
  background: rgb(0 0 0 / 0.45);
}
h2 {
  margin: 0 0 8px;
  font-size: 1.05rem;
}
p {
  margin: 0 0 18px;
  color: var(--muted);
  line-height: 1.45;
  font-size: 0.92rem;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: 8px;
}
</style>
