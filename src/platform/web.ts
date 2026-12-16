import type { OpenedPdf, Platform, SaveResult } from './types'
import { UserFacingError } from './types'

function isPdf(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}

async function readFile(file: File): Promise<OpenedPdf> {
  return { name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) }
}

type SaveFilePicker = (opts: {
  suggestedName?: string
  types?: { description: string; accept: Record<string, string[]> }[]
}) => Promise<FileSystemFileHandle & { createWritable(): Promise<FileSystemWritableFileStream> }>

type LaunchQueue = { setConsumer(cb: (params: { files: readonly FileSystemFileHandle[] }) => void): void }

function download(bytes: Uint8Array, name: string) {
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.rel = 'noopener'
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

export const webPlatform: Platform = {
  kind: 'web',

  openPdf() {
    return new Promise((resolve, reject) => {
      const input = document.createElement('input')
      input.type = 'file'
      input.accept = 'application/pdf,.pdf'
      input.style.display = 'none'
      input.addEventListener('change', () => {
        const file = input.files?.[0]
        input.remove()
        if (!file) return resolve(null)
        if (!isPdf(file)) return reject(new UserFacingError(`"${file.name}" is not a PDF.`))
        readFile(file).then(resolve, reject)
      })
      input.addEventListener('cancel', () => (input.remove(), resolve(null)))
      document.body.appendChild(input)
      input.click()
    })
  },

  async savePdf(produce, suggestedName): Promise<SaveResult> {
    const picker = (window as unknown as { showSaveFilePicker?: SaveFilePicker }).showSaveFilePicker
    if (picker) {
      let handle
      try {
        handle = await picker({
          suggestedName,
          types: [{ description: 'PDF document', accept: { 'application/pdf': ['.pdf'] } }],
        })
      } catch (e) {
        if ((e as DOMException)?.name === 'AbortError') return { saved: false }
        throw e
      }
      const bytes = await produce()
      const writable = await handle.createWritable()
      await writable.write(bytes as BufferSource)
      await writable.close()
      return { saved: true, name: handle.name }
    }
    download(await produce(), suggestedName)
    return { saved: true, name: suggestedName }
  },

  onExternalOpen(handler, onError) {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
    const over = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'copy'
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      const file = Array.from(e.dataTransfer?.files ?? []).find(isPdf)
      if (!file) return onError('Only PDF files can be opened.')
      readFile(file).then(handler, () => onError(`"${file.name}" couldn't be read.`))
    }
    window.addEventListener('dragover', over)
    window.addEventListener('drop', drop)

    // Installed PWA opened via "Open with…" (file_handlers in the manifest).
    const lq = (window as unknown as { launchQueue?: LaunchQueue }).launchQueue
    lq?.setConsumer(async ({ files }) => {
      const fh = files[0]
      if (!fh || fh.kind !== 'file') return
      try {
        const file = await (fh as FileSystemFileHandle).getFile()
        handler(await readFile(file))
      } catch {
        onError("The file couldn't be opened.")
      }
    })

    return () => {
      window.removeEventListener('dragover', over)
      window.removeEventListener('drop', drop)
    }
  },
}
