<script setup lang="ts">
import { dismiss, notices } from '../notify'
import Icon from './Icon.vue'
</script>

<template>
  <div class="notices">
    <!-- Separate live regions so errors interrupt and info doesn't. -->
    <div role="alert" class="stack">
      <div v-for="n in notices.filter((n) => n.kind === 'error')" :key="n.id" class="notice error">
        <span>{{ n.text }}</span>
        <button type="button" class="icon-btn tiny" aria-label="Dismiss" @click="dismiss(n.id)"><Icon name="close" :size="15" /></button>
      </div>
    </div>
    <div role="status" class="stack">
      <div v-for="n in notices.filter((n) => n.kind !== 'error')" :key="n.id" class="notice" :class="n.kind">
        <span>{{ n.text }}</span>
        <button v-if="n.action" type="button" class="btn small primary" @click="n.action.run(), dismiss(n.id)">{{ n.action.label }}</button>
        <button type="button" class="icon-btn tiny" aria-label="Dismiss" @click="dismiss(n.id)"><Icon name="close" :size="15" /></button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.notices {
  position: fixed;
  bottom: max(16px, env(safe-area-inset-bottom));
  left: 50%;
  transform: translateX(-50%);
  z-index: 50;
  display: flex;
  flex-direction: column;
  gap: 8px;
  width: min(520px, calc(100vw - 24px));
  pointer-events: none;
}
.stack {
  display: flex;
  flex-direction: column;
  gap: 8px;
}
.notice {
  pointer-events: auto;
  display: flex;
  align-items: flex-start;
  gap: 10px;
  justify-content: space-between;
  padding: 10px 10px 10px 14px;
  border-radius: 10px;
  background: var(--surface);
  color: var(--text);
  border: 1px solid var(--border);
  border-left: 4px solid var(--accent);
  box-shadow: var(--shadow);
  font-size: 0.9rem;
  line-height: 1.4;
}
.notice span {
  padding-top: 3px;
  flex: 1;
}
.notice.error {
  border-left-color: var(--danger);
}
.notice.success {
  border-left-color: var(--success);
}
</style>
