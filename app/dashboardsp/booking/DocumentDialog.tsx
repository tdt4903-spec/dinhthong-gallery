'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { Download, Eraser, FileSignature, Loader2, PenLine, Printer, Share2, Upload, X } from 'lucide-react'
import { canvasToBlob, printBookingDocument } from '@/lib/booking-document'

export type Signer = { name: string; role: string; signature: HTMLImageElement | null }
type SignatureSettings = { signer_name: string; signer_role: string; signature_data: string }

const LOCAL_KEY = 'dt_booking_signature_v1'

export function loadImage(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null)
  return new Promise(resolve => {
    const image = new Image()
    image.onload = () => resolve(image)
    image.onerror = () => resolve(null)
    image.src = src
  })
}

export function titleCase(value: string) {
  return value.toLocaleLowerCase('vi-VN').replace(/(^|\s)(\p{L})/gu, (_, space: string, letter: string) => space + letter.toLocaleUpperCase('vi-VN'))
}

export function slugName(value: string) {
  return value
    .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/đ/gi, 'd')
    .replace(/[^a-zA-Z0-9]+/g, '-').replace(/^-|-$/g, '').toLowerCase()
}

/** Crop a drawn or uploaded signature to its ink and make the paper transparent. */
function cleanSignature(source: CanvasImageSource, width: number, height: number): string {
  const scale = Math.min(1, 900 / Math.max(width, height))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) return ''
  ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
  const pixels = ctx.getImageData(0, 0, canvas.width, canvas.height)
  const data = pixels.data
  let minX = canvas.width, minY = canvas.height, maxX = -1, maxY = -1
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      const i = (y * canvas.width + x) * 4
      const light = (data[i] + data[i + 1] + data[i + 2]) / 3
      // Light paper → transparent; ink keeps its colour with soft edges.
      const alpha = data[i + 3] * Math.max(0, Math.min(1, (235 - light) / 90))
      data[i + 3] = alpha
      if (alpha > 24) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return ''
  ctx.putImageData(pixels, 0, 0)
  const pad = 8
  const cropX = Math.max(0, minX - pad), cropY = Math.max(0, minY - pad)
  const cropW = Math.min(canvas.width, maxX + pad) - cropX, cropH = Math.min(canvas.height, maxY + pad) - cropY
  const out = document.createElement('canvas')
  out.width = cropW
  out.height = cropH
  out.getContext('2d')?.drawImage(canvas, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH)
  return out.toDataURL('image/png')
}

/**
 * Preview of a sheet for a customer (booking sheet or price quote) with
 * print / save as image / share, and the studio signature used on it.
 * `build` must be stable (useCallback) and draws the sheet for a signer.
 */
export default function DocumentDialog({
  heading,
  fileName,
  printTitle,
  landscape = false,
  fallbackSignerName,
  build,
  controls,
  supabase,
  dark,
  onClose,
}: {
  heading: string
  fileName: string
  printTitle: string
  landscape?: boolean
  fallbackSignerName: string
  build: (signer: Signer) => HTMLCanvasElement
  controls?: ReactNode
  supabase: SupabaseClient
  dark: boolean
  onClose: () => void
}) {
  const [settings, setSettings] = useState<SignatureSettings>({ signer_name: '', signer_role: 'Đại diện studio', signature_data: '' })
  const [settingsReady, setSettingsReady] = useState(false)
  const [savedRemotely, setSavedRemotely] = useState(true)
  const [signing, setSigning] = useState(false)
  const [savingSignature, setSavingSignature] = useState(false)
  const [message, setMessage] = useState('')
  const [preview, setPreview] = useState('')
  const [busy, setBusy] = useState<'' | 'download' | 'share' | 'print'>('')
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const canShareFiles = useMemo(() => {
    if (typeof navigator === 'undefined' || !navigator.canShare) return false
    try {
      return navigator.canShare({ files: [new File([''], 'x.png', { type: 'image/png' })] })
    } catch {
      return false
    }
  }, [])

  // Signature: shared by every admin device through Supabase; this browser's copy is the fallback.
  useEffect(() => {
    let cancelled = false
    void (async () => {
      const { data, error } = await supabase.from('booking_document_settings').select('signer_name,signer_role,signature_data').eq('id', 'main').maybeSingle()
      if (cancelled) return
      if (error) {
        setSavedRemotely(false)
        let local: Partial<SignatureSettings> | null = null
        try {
          local = JSON.parse(window.localStorage.getItem(LOCAL_KEY) || 'null')
        } catch { /* nothing stored */ }
        setSettings(current => ({ ...current, signer_name: fallbackSignerName, ...(local && typeof local === 'object' ? local : {}) }))
      } else if (data) {
        setSettings({ signer_name: data.signer_name || fallbackSignerName, signer_role: data.signer_role || 'Đại diện studio', signature_data: data.signature_data || '' })
      } else {
        setSettings(current => ({ ...current, signer_name: fallbackSignerName }))
      }
      setSettingsReady(true)
    })()
    return () => { cancelled = true }
  }, [fallbackSignerName, supabase])

  useEffect(() => {
    if (!settingsReady) return
    let cancelled = false
    void loadImage(settings.signature_data).then(signature => {
      if (cancelled) return
      const canvas = build({ name: settings.signer_name || 'Dinh Thong', role: settings.signer_role || 'Đại diện studio', signature })
      canvasRef.current = canvas
      setPreview(canvas.toDataURL('image/png'))
    })
    return () => { cancelled = true }
  }, [build, settings.signature_data, settings.signer_name, settings.signer_role, settingsReady])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !signing) onClose() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose, signing])

  async function download() {
    if (!canvasRef.current) return
    setBusy('download')
    try {
      const blob = await canvasToBlob(canvasRef.current)
      const url = URL.createObjectURL(blob)
      const link = document.createElement('a')
      link.href = url
      link.download = fileName
      document.body.appendChild(link)
      link.click()
      link.remove()
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000)
    } finally {
      setBusy('')
    }
  }

  async function share() {
    if (!canvasRef.current) return
    setBusy('share')
    try {
      const blob = await canvasToBlob(canvasRef.current)
      await navigator.share({ files: [new File([blob], fileName, { type: 'image/png' })], title: printTitle })
    } catch (error) {
      if ((error as Error)?.name !== 'AbortError') setMessage('Không mở được bảng chia sẻ. Hãy dùng “Tải ảnh”.')
    } finally {
      setBusy('')
    }
  }

  function print() {
    if (!canvasRef.current) return
    setBusy('print')
    try {
      printBookingDocument(canvasRef.current, printTitle, landscape)
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Không in được.')
    } finally {
      window.setTimeout(() => setBusy(''), 800)
    }
  }

  async function saveSettings(next: SignatureSettings) {
    setSavingSignature(true)
    setMessage('')
    setSettings(next)
    try {
      window.localStorage.setItem(LOCAL_KEY, JSON.stringify(next))
    } catch { /* private mode: still saved below */ }
    const { error } = await supabase.from('booking_document_settings').upsert({ id: 'main', ...next, updated_at: new Date().toISOString() })
    setSavedRemotely(!error)
    setMessage(error ? 'Đã lưu chữ ký trên máy này (chưa đồng bộ được cho thiết bị khác).' : 'Đã lưu chữ ký cho mọi thiết bị Admin.')
    setSavingSignature(false)
  }

  async function uploadSignature(file: File | undefined) {
    if (!file) return
    if (!file.type.startsWith('image/') || file.type === 'image/svg+xml') { setMessage('Vui lòng chọn ảnh JPG hoặc PNG.'); return }
    const url = URL.createObjectURL(file)
    try {
      const image = await loadImage(url)
      if (!image) { setMessage('Không đọc được ảnh chữ ký.'); return }
      const data = cleanSignature(image, image.naturalWidth, image.naturalHeight)
      if (!data) { setMessage('Không thấy nét chữ ký trong ảnh. Hãy chụp chữ ký trên giấy trắng.'); return }
      await saveSettings({ ...settings, signature_data: data })
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  const panel = dark ? 'border-white/10 bg-[#081710] text-white' : 'border-black/10 bg-[#fbfcf7] text-[#10261d]'
  const subtle = dark ? 'border-white/10 bg-white/[0.04]' : 'border-black/[0.08] bg-white'

  return (
    <div className="fixed inset-0 z-[9999] flex items-end justify-center sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="document-dialog-title">
      <button type="button" aria-label="Đóng" onClick={onClose} className="absolute inset-0 cursor-default bg-[#02110b]/72 backdrop-blur-[6px]" />
      <div className={`relative flex max-h-[96dvh] w-full max-w-6xl flex-col overflow-hidden rounded-t-[24px] border shadow-2xl sm:rounded-[24px] ${panel}`}>
        <div className="flex items-center gap-3 border-b border-current/10 px-4 py-3 sm:px-5">
          <FileSignature className="h-5 w-5 text-emerald-600" />
          <h3 id="document-dialog-title" className="flex-1 font-serif text-lg font-semibold sm:text-xl">{heading}</h3>
          <button type="button" onClick={onClose} aria-label="Đóng" className="flex h-10 w-10 items-center justify-center rounded-full hover:bg-black/5"><X className="h-5 w-5" /></button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain md:grid md:grid-cols-[minmax(0,1fr)_320px] md:overflow-hidden">
          <div className={`p-3 sm:p-5 md:min-h-0 md:overflow-y-auto ${dark ? 'bg-black/30' : 'bg-[#e9eee9]'}`}>
            {preview
              ? <img src={preview} alt="Xem trước phiếu" className={`mx-auto w-full rounded-md bg-white shadow-lg ${landscape ? 'max-w-[900px]' : 'max-w-[640px]'}`} />
              : <div className="flex h-80 items-center justify-center"><Loader2 className="h-6 w-6 animate-spin opacity-40" /></div>}
          </div>

          <div className="space-y-4 border-t border-current/10 p-4 md:overflow-y-auto md:border-l md:border-t-0">
            {controls}

            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={print} disabled={!preview || busy !== ''} className="flex min-h-12 items-center justify-center gap-2 rounded-xl border border-current/15 text-sm font-semibold disabled:opacity-40">
                {busy === 'print' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Printer className="h-4 w-4" />} In phiếu
              </button>
              <button type="button" onClick={() => void download()} disabled={!preview || busy !== ''} className="flex min-h-12 items-center justify-center gap-2 rounded-xl bg-emerald-700 text-sm font-semibold text-white disabled:opacity-40">
                {busy === 'download' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />} Tải ảnh
              </button>
              {canShareFiles && (
                <button type="button" onClick={() => void share()} disabled={!preview || busy !== ''} className="col-span-2 flex min-h-12 items-center justify-center gap-2 rounded-xl border border-emerald-600/40 text-sm font-semibold text-emerald-700 disabled:opacity-40">
                  {busy === 'share' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />} Gửi qua Zalo / Messenger…
                </button>
              )}
            </div>

            <div className={`space-y-3 rounded-2xl border p-3 ${subtle}`}>
              <div className="flex items-center justify-between">
                <div className="text-[10px] font-bold uppercase tracking-[0.14em] opacity-50">Chữ ký của bạn</div>
                {settings.signature_data && <button type="button" onClick={() => void saveSettings({ ...settings, signature_data: '' })} className="text-[11px] font-semibold text-red-500">Xoá chữ ký</button>}
              </div>
              <div className="flex h-24 items-center justify-center rounded-xl border border-dashed border-current/20 bg-white">
                {settings.signature_data
                  ? <img src={settings.signature_data} alt="Chữ ký" className="max-h-20 max-w-[85%] object-contain" />
                  : <span className="text-xs text-gray-400">Chưa có chữ ký</span>}
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button type="button" onClick={() => setSigning(true)} disabled={savingSignature} className="flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-current/15 text-xs font-semibold"><PenLine className="h-4 w-4" /> Ký tên</button>
                <label className="flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border border-current/15 text-xs font-semibold">
                  <Upload className="h-4 w-4" /> Ảnh chữ ký
                  <input type="file" accept="image/png,image/jpeg,image/webp,image/heic" className="sr-only" onChange={event => { void uploadSignature(event.target.files?.[0]); event.target.value = '' }} />
                </label>
              </div>
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold opacity-60">Họ tên người ký</span>
                <input value={settings.signer_name} onChange={event => setSettings({ ...settings, signer_name: event.target.value })}
                  onBlur={() => void saveSettings(settings)} maxLength={120}
                  className={`h-10 w-full rounded-xl border px-3 text-sm outline-none ${subtle}`} />
              </label>
              <label className="block">
                <span className="mb-1 block text-[10px] font-semibold opacity-60">Chức danh</span>
                <input value={settings.signer_role} onChange={event => setSettings({ ...settings, signer_role: event.target.value })}
                  onBlur={() => void saveSettings(settings)} maxLength={120}
                  className={`h-10 w-full rounded-xl border px-3 text-sm outline-none ${subtle}`} />
              </label>
              {!savedRemotely && <p className="text-[11px] leading-5 text-amber-600">Chữ ký đang lưu trên máy này. Thiết bị khác cần ký lại.</p>}
            </div>

            {message && <p role="status" className="text-xs leading-5 opacity-80">{message}</p>}
          </div>
        </div>
      </div>

      {signing && (
        <SignaturePad
          dark={dark}
          onCancel={() => setSigning(false)}
          onSave={data => { setSigning(false); void saveSettings({ ...settings, signature_data: data }) }}
        />
      )}
    </div>
  )
}

function SignaturePad({ dark, onCancel, onSave }: { dark: boolean; onCancel: () => void; onSave: (data: string) => void }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const drawing = useRef(false)
  const last = useRef<{ x: number; y: number } | null>(null)
  const [empty, setEmpty] = useState(true)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ratio = Math.max(1, window.devicePixelRatio || 1)
    const rect = canvas.getBoundingClientRect()
    canvas.width = Math.round(rect.width * ratio)
    canvas.height = Math.round(rect.height * ratio)
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    ctx.scale(ratio, ratio)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, rect.width, rect.height)
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.strokeStyle = '#13233f'
  }, [])

  function point(event: ReactPointerEvent<HTMLCanvasElement>) {
    const rect = event.currentTarget.getBoundingClientRect()
    return { x: event.clientX - rect.left, y: event.clientY - rect.top }
  }

  function start(event: ReactPointerEvent<HTMLCanvasElement>) {
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drawing.current = true
    last.current = point(event)
  }

  function move(event: ReactPointerEvent<HTMLCanvasElement>) {
    if (!drawing.current || !last.current) return
    const ctx = event.currentTarget.getContext('2d')
    if (!ctx) return
    const next = point(event)
    const pressure = event.pressure && event.pointerType === 'pen' ? event.pressure : 0.5
    ctx.lineWidth = 1.8 + pressure * 2.6
    ctx.beginPath()
    ctx.moveTo(last.current.x, last.current.y)
    ctx.lineTo(next.x, next.y)
    ctx.stroke()
    last.current = next
    setEmpty(false)
  }

  function end() {
    drawing.current = false
    last.current = null
  }

  function clear() {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return
    ctx.save()
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    ctx.restore()
    setEmpty(true)
  }

  function save() {
    const canvas = canvasRef.current
    if (!canvas) return
    const data = cleanSignature(canvas, canvas.width, canvas.height)
    if (data) onSave(data)
  }

  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/70 p-3" role="dialog" aria-modal="true" aria-label="Ký tên">
      <div className={`w-full max-w-2xl rounded-[22px] border p-4 shadow-2xl ${dark ? 'border-white/10 bg-[#081710] text-white' : 'border-black/10 bg-[#fbfcf7] text-[#10261d]'}`}>
        <div className="mb-3 flex items-center justify-between">
          <h4 className="font-serif text-lg font-semibold">Ký tên vào ô bên dưới</h4>
          <button type="button" onClick={onCancel} aria-label="Đóng" className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-black/5"><X className="h-5 w-5" /></button>
        </div>
        <canvas
          ref={canvasRef}
          onPointerDown={start}
          onPointerMove={move}
          onPointerUp={end}
          onPointerCancel={end}
          onPointerLeave={end}
          className="block h-[220px] w-full touch-none rounded-xl border border-dashed border-gray-300 bg-white sm:h-[260px]"
        />
        <p className="mt-2 text-xs opacity-60">Dùng chuột, ngón tay hoặc bút cảm ứng. Chữ ký được dùng cho mọi phiếu sau này.</p>
        <div className="mt-3 flex gap-2">
          <button type="button" onClick={clear} className="flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-current/15 text-sm font-semibold"><Eraser className="h-4 w-4" /> Ký lại</button>
          <button type="button" onClick={save} disabled={empty} className="flex min-h-11 flex-[2] items-center justify-center gap-1.5 rounded-xl bg-emerald-700 text-sm font-semibold text-white disabled:opacity-40">Lưu chữ ký</button>
        </div>
      </div>
    </div>
  )
}
