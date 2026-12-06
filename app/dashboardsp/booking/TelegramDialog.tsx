'use client'

import { useCallback, useEffect, useState } from 'react'
import type { SupabaseClient } from '@supabase/supabase-js'
import { CheckCircle2, Loader2, Send, X } from 'lucide-react'

type Status = {
  hasToken: boolean
  tokenValid?: boolean
  username?: string
  chats: number
  webhookReady?: boolean
  lastError?: string
}

/** Bot Telegram: status, connect (webhook + menu) and a test message. */
export default function TelegramDialog({ supabase, dark, onClose }: { supabase: SupabaseClient; dark: boolean; onClose: () => void }) {
  const [status, setStatus] = useState<Status | null>(null)
  const [busy, setBusy] = useState<'' | 'connect' | 'test'>('')
  const [message, setMessage] = useState('')

  const call = useCallback(async (method: 'GET' | 'POST', body?: object) => {
    const { data } = await supabase.auth.getSession()
    const res = await fetch('/api/telegram/setup', {
      method,
      headers: { Authorization: `Bearer ${data.session?.access_token || ''}`, 'Content-Type': 'application/json' },
      body: body ? JSON.stringify(body) : undefined,
    })
    return res.json().catch(() => ({ ok: false, error: 'Lỗi máy chủ.' }))
  }, [supabase])

  const refresh = useCallback(() => call('GET').then(result => setStatus(result.ok ? result : { hasToken: false, chats: 0 })), [call])

  useEffect(() => { void refresh() }, [refresh])

  const run = async (action: 'connect' | 'test') => {
    setBusy(action)
    setMessage('')
    const result = await call('POST', { action })
    setMessage(result.ok ? (action === 'connect' ? 'Đã kết nối bot với web.' : 'Đã gửi tin thử, mở Telegram để xem.') : (result.error || 'Không thành công.'))
    setBusy('')
    void refresh()
  }

  const step = (done: boolean | undefined, title: string, detail: React.ReactNode) => (
    <li className="flex gap-3">
      <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${done ? 'bg-emerald-600 text-white' : dark ? 'bg-white/10' : 'bg-black/[0.06]'}`}>
        {done ? <CheckCircle2 className="h-4 w-4" /> : '•'}
      </span>
      <div className="min-w-0 text-sm"><p className="font-bold">{title}</p><div className="mt-1 leading-relaxed opacity-75">{detail}</div></div>
    </li>
  )

  return (
    <div className="fixed inset-0 z-[9998] flex items-end justify-center sm:items-center sm:p-5" role="dialog" aria-modal="true" aria-labelledby="telegram-title">
      <button type="button" aria-label="Đóng" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className={`relative w-full max-w-lg rounded-t-[24px] border p-5 shadow-2xl sm:rounded-[24px] ${dark ? 'border-white/10 bg-[#081710] text-white' : 'border-black/10 bg-[#fbfcf7] text-[#10261d]'}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[10px] font-bold tracking-[.2em] text-emerald-600">THÔNG BÁO</p>
            <h2 id="telegram-title" className="mt-1 text-xl font-bold">Bot Telegram</h2>
          </div>
          <button type="button" onClick={onClose} aria-label="Đóng" className="rounded-xl p-2 hover:bg-black/5"><X className="h-5 w-5" /></button>
        </div>

        {!status ? (
          <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin" /></div>
        ) : (
          <ol className="mt-5 space-y-4">
            {step(status.tokenValid, 'Tạo bot và thêm token', status.tokenValid
              ? <>Bot: <b>@{status.username}</b></>
              : <>Nhắn <b>@BotFather</b> → <code>/newbot</code>, lấy token rồi thêm biến <code>TELEGRAM_BOT_TOKEN</code> trên Vercel và deploy lại.{status.hasToken ? ' (Token hiện tại không hợp lệ.)' : ''}</>)}
            {step(status.chats > 0, 'Thêm Chat ID của bạn', status.chats > 0
              ? <>{status.chats} chat được nhận thông báo.</>
              : <>Nhắn <code>/start</code> cho bot, bot trả về Chat ID. Thêm biến <code>TELEGRAM_CHAT_ID</code> trên Vercel (nhiều người: cách nhau dấu phẩy).</>)}
            {step(status.webhookReady, 'Kết nối bot với web', status.webhookReady
              ? <>Đã kết nối.{status.lastError ? <> Lỗi gần nhất: {status.lastError}</> : null}</>
              : <>Bấm “Kết nối” để bot nhận lệnh và nút bấm.</>)}
          </ol>
        )}

        {message && <p className="mt-4 rounded-xl bg-emerald-600/10 px-3 py-2 text-sm">{message}</p>}

        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={!status?.tokenValid || !!busy} onClick={() => run('connect')}
            className={`inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-xs font-bold disabled:opacity-40 ${dark ? 'border-white/15' : 'border-black/10 bg-white'}`}>
            {busy === 'connect' && <Loader2 className="h-4 w-4 animate-spin" />}{status?.webhookReady ? 'Kết nối lại' : 'Kết nối'}
          </button>
          <button type="button" disabled={!status?.tokenValid || !status?.chats || !!busy} onClick={() => run('test')}
            className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 text-xs font-bold text-white disabled:opacity-40">
            {busy === 'test' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}Gửi tin thử
          </button>
        </div>
      </div>
    </div>
  )
}
