<script setup lang="ts">
import { nextTick, ref } from 'vue'
import { useSignaturesStore } from '../stores/signatures'
import { useDocumentStore } from '../stores/document'
import { confirmDialog, describeError, notify } from '../notify'
import { MAX_SIGNATURES } from '../types'
import Icon from './Icon.vue'

const emit = defineEmits<{ new: [] }>()
const sigs = useSignaturesStore()
const doc = useDocumentStore()

const editingId = ref<string | null>(null)
const draftName = ref('')
const nameInput = ref<HTMLInputElement[]>([])

function arm(id: string) {
  if (!doc.isOpen) {
    notify('info', 'Open a PDF first, then pick a signature to place it.')
    return
  }
  doc.armedSignatureId = doc.armedSignatureId === id ? null : id
  doc.selectedId = null
}

async function startRename(id: string, current: string) {
  editingId.value = id
  draftName.value = current
  await nextTick()
  nameInput.value[0]?.select()
}

async function commitRename() {
  const id = editingId.value
  if (!id) return
  editingId.value = null
  try {
    await sigs.rename(id, draftName.value)
  } catch (e) {
    notify('error', describeError(e, "The new name couldn't be saved."))
  }
}

async function remove(id: string, name: string) {
  const ok = await confirmDialog({
    title: `Delete “${name}”?`,
    body: 'It will be removed from your saved signatures. Copies already placed in the open document stay where they are.',
    confirmLabel: 'Delete',
    danger: true,
  })
  if (!ok) return
  if (doc.armedSignatureId === id) doc.armedSignatureId = null
  try {
    await sigs.remove(id)
  } catch (e) {
    notify('error', describeError(e, "The signature couldn't be deleted."))
  }
}

async function move(id: string, delta: -1 | 1) {
  try {
    await sigs.move(id, delta)
  } catch (e) {
    notify('error', describeError(e, "The new order couldn't be saved."))
  }
}
</script>

<template>
  <section class="tray" aria-labelledby="tray-title">
    <header class="tray-head">
      <h2 id="tray-title">Signatures <span class="count">{{ sigs.list.length }}/{{ MAX_SIGNATURES }}</span></h2>
      <button
        class="btn primary small"
        type="button"
        :disabled="!sigs.canAdd"
        :aria-describedby="sigs.canAdd ? undefined : 'tray-limit'"
        @click="emit('new')"
      >
        <Icon name="plus" :size="16" /> New
      </button>
    </header>
    <p v-if="!sigs.canAdd" id="tray-limit" class="tray-note">
      You can keep up to {{ MAX_SIGNATURES }} signatures. Delete one to add another.
    </p>
    <p v-if="sigs.persistError" class="tray-note warn" role="alert">{{ sigs.persistError }}</p>
    <p v-else-if="sigs.storageAtRisk && sigs.list.length" class="tray-note caution" data-testid="storage-at-risk">
      Your browser hasn't agreed to keep these signatures. It may delete them if space runs low or you don't
      visit for a while. Installing Cachet as an app makes it more likely to keep them.
    </p>

    <p v-if="sigs.loaded && !sigs.list.length" class="tray-empty">
      Draw your signature once, then place it on any page.
    </p>

    <ul class="tray-list">
      <li v-for="(s, i) in sigs.sorted" :key="s.id" class="sig" :class="{ armed: doc.armedSignatureId === s.id }">
        <button
          type="button"
          class="sig-pick"
          :aria-pressed="doc.armedSignatureId === s.id"
          :aria-label="`Place ${s.name}`"
          :title="doc.isOpen ? `Place “${s.name}” on a page` : 'Open a PDF to place this signature'"
          @click="arm(s.id)"
        >
          <img :src="sigs.urlFor(s.id)" alt="" draggable="false" />
        </button>
        <div class="sig-meta">
          <input
            v-if="editingId === s.id"
            ref="nameInput"
            v-model="draftName"
            class="sig-name-input"
            :aria-label="`New name for ${s.name}`"
            maxlength="60"
            @keydown.enter.prevent="commitRename"
            @keydown.esc.prevent="editingId = null"
            @blur="commitRename"
          />
          <span v-else class="sig-name" :title="s.name">{{ s.name }}</span>
          <div class="sig-actions">
            <button type="button" class="icon-btn tiny" :aria-label="`Rename ${s.name}`" title="Rename" @click="startRename(s.id, s.name)">
              <Icon name="edit" :size="15" />
            </button>
            <button type="button" class="icon-btn tiny" :aria-label="`Move ${s.name} up`" title="Move up" :disabled="i === 0" @click="move(s.id, -1)">
              <Icon name="up" :size="15" />
            </button>
            <button type="button" class="icon-btn tiny" :aria-label="`Move ${s.name} down`" title="Move down" :disabled="i === sigs.sorted.length - 1" @click="move(s.id, 1)">
              <Icon name="down" :size="15" />
            </button>
            <button type="button" class="icon-btn tiny danger" :aria-label="`Delete ${s.name}`" title="Delete" @click="remove(s.id, s.name)">
              <Icon name="trash" :size="15" />
            </button>
          </div>
        </div>
      </li>
    </ul>
  </section>
</template>

<style scoped>
.tray {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 14px;
  min-width: 0;
}
.tray-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
}
.tray-head h2 {
  margin: 0;
  font-size: 0.95rem;
  font-weight: 600;
}
.count {
  color: var(--muted);
  font-weight: 500;
  font-size: 0.8rem;
  margin-left: 4px;
}
.tray-note,
.tray-empty {
  margin: 0;
  font-size: 0.8rem;
  color: var(--muted);
  line-height: 1.4;
}
.tray-note.warn {
  color: var(--danger);
}
.tray-note.caution {
  color: var(--text);
  background: var(--hover);
  border-left: 3px solid var(--border-strong);
  border-radius: 6px;
  padding: 8px 10px;
}
.tray-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.sig {
  border: 1px solid var(--border);
  border-radius: 10px;
  overflow: hidden;
  background: var(--surface);
}
.sig.armed {
  border-color: var(--accent);
  box-shadow: 0 0 0 2px var(--accent-soft);
}
.sig-pick {
  display: grid;
  /* Definite tracks, so the image's max-width/max-height: 100% resolve
     against the box. With auto tracks a tall signature spills out. */
  grid-template: minmax(0, 1fr) / minmax(0, 1fr);
  place-items: center;
  width: 100%;
  height: 72px;
  overflow: hidden;
  padding: 8px 12px;
  border: none;
  background: #fff;
  cursor: pointer;
}
.sig-pick:focus-visible {
  outline: 2px solid var(--accent);
  outline-offset: -2px;
}
.sig-pick img {
  max-width: 100%;
  max-height: 100%;
  object-fit: contain;
  pointer-events: none;
}
.sig-meta {
  display: flex;
  align-items: center;
  gap: 4px;
  padding: 4px 4px 4px 10px;
  border-top: 1px solid var(--border);
  min-height: 34px;
}
.sig-name {
  flex: 1;
  min-width: 0;
  font-size: 0.82rem;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.sig-name-input {
  flex: 1;
  min-width: 0;
  font: inherit;
  font-size: 0.82rem;
  padding: 3px 6px;
  border: 1px solid var(--accent);
  border-radius: 6px;
  background: var(--bg);
  color: var(--text);
}
.sig-actions {
  display: flex;
  gap: 1px;
  opacity: 0.55;
  transition: opacity 0.15s;
}
.sig:hover .sig-actions,
.sig:focus-within .sig-actions {
  opacity: 1;
}
@media (hover: none) {
  .sig-actions {
    opacity: 1;
  }
}

@media (max-width: 760px) {
  .tray-list {
    flex-direction: row;
    overflow-x: auto;
    padding-bottom: 4px;
  }
  .sig {
    flex: 0 0 170px;
  }
  .sig-pick {
    height: 56px;
  }
}
</style>
