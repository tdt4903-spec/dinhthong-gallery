'use server'

import { LicenseError, PLANS, isProductId, type LicenseRecord, type ProductId } from '@/lib/snapselect-license/core'
import { getLicenseService, isGalleryAdmin } from '@/lib/snapselect-license/server'

export type ActionResult<T = object> = ({ ok: true } & T) | { ok: false; error: string; denied?: boolean }

async function guarded<T extends object>(work: () => Promise<T>): Promise<ActionResult<T>> {
  if (!(await isGalleryAdmin())) return { ok: false, error: 'Vui lòng đăng nhập bằng tài khoản quản trị.', denied: true }
  try {
    return { ok: true, ...(await work()) }
  } catch (error) {
    if (error instanceof LicenseError) return { ok: false, error: error.message }
    console.error('[snapselect-license] admin', error)
    const missingKey = error instanceof Error && error.message.includes('SNAPSELECT_LICENSE_PRIVATE_KEY')
    return { ok: false, error: missingKey ? 'Chưa đặt SNAPSELECT_LICENSE_PRIVATE_KEY trên Vercel.' : 'Chưa thực hiện được. Kiểm tra bảng snapselect_licenses và cấu hình máy chủ bản quyền.' }
  }
}

export type LicenseRow = Omit<LicenseRecord, 'history' | 'version'>

/** Phần mềm của key (mặc định SnapSelect Pro). Kiểm tra lại ở server vì action nhận dữ liệu từ trình duyệt. */
const service = (product: unknown) => {
  if (product !== undefined && !isProductId(product)) throw new LicenseError('bad_product', 'Phần mềm không hợp lệ.')
  return getLicenseService((product as ProductId | undefined) ?? 'snapselect')
}

export async function listLicenses(product?: ProductId) {
  return guarded(async () => {
    const records = await service(product).list()
    const licenses: LicenseRow[] = records.map((record) => {
      const row: Partial<LicenseRecord> = { ...record }
      delete row.history
      delete row.version
      return row as LicenseRow
    })
    return { licenses, now: Math.floor(Date.now() / 1000) }
  })
}

export async function issueLicense(input: { customer: string; email: string; order: string; plan: string; seats: number; note: string; machineId?: string }, product?: ProductId) {
  return guarded(async () => {
    if (!PLANS.includes(input.plan as LicenseRecord['plan'])) throw new LicenseError('bad_plan', 'Chọn gói hợp lệ.')
    if (!String(input.customer || input.email || '').trim()) throw new LicenseError('bad_customer', 'Nhập tên khách hoặc email.')
    const { record, key } = await service(product).issue(input)
    return { lid: record.lid, key }
  })
}

export async function getLicenseKey(lid: string, product?: ProductId) {
  return guarded(async () => {
    const svc = service(product)
    return { key: svc.customerKey(await svc.load(String(lid))) }
  })
}

export async function extendLicense(lid: string, change: { months?: number; years?: number; lifetime?: boolean }, product?: ProductId) {
  return guarded(async () => { await service(product).extend(String(lid), change); return {} })
}

export async function setLicenseStatus(lid: string, status: 'active' | 'revoked', reason = '', product?: ProductId) {
  return guarded(async () => {
    if (status !== 'active' && status !== 'revoked') throw new LicenseError('bad_status', 'Trạng thái không hợp lệ.')
    await service(product).setStatus(String(lid), status, String(reason).slice(0, 200))
    return {}
  })
}

export async function deleteLicense(lid: string, product?: ProductId) {
  return guarded(async () => { await service(product).remove(String(lid)); return {} })
}

export async function setLicenseSeats(lid: string, seats: number, product?: ProductId) {
  return guarded(async () => { await service(product).setSeats(String(lid), seats); return {} })
}

export async function removeLicenseMachine(lid: string, machineId: string, product?: ProductId) {
  return guarded(async () => { await service(product).removeMachine(String(lid), String(machineId)); return {} })
}

export async function createOfflineActivation(lid: string, machineId: string, days: number, product?: ProductId) {
  return guarded(async () => ({ activation: await service(product).offlineActivation(String(lid), String(machineId), Number(days)) }))
}
