import { previewWorkbook } from '@/lib/workbookIngest'

interface PreviewRequest {
  id: number
  payload: {
    fileName: string
    buffer: ArrayBuffer
    existingFingerprints?: string[]
  }
}

self.addEventListener('message', async (ev: MessageEvent<PreviewRequest>) => {
  const req = ev.data
  if (!req || typeof req.id !== 'number') return

  try {
    const { fileName, buffer, existingFingerprints } = req.payload
    const result = await previewWorkbook(fileName, buffer, existingFingerprints)
    self.postMessage({ id: req.id, ok: true, result })
  } catch (err) {
    self.postMessage({ id: req.id, ok: false, error: err instanceof Error ? err.message : String(err) })
  }
})
