import dayjs, { type Dayjs } from 'dayjs'
import type { Building } from '../types'

export interface BuildingFormValues {
  name: string
  address?: string
  invoiceDueDay: number
  pickupRange: [Dayjs, Dayjs]
  pickupCutoff: Dayjs
  bankBin?: string
  bankAccountNo?: string
  bankAccountName?: string
}

export const HM = 'HH:mm'

export const toFormValues = (b?: Partial<Building>): BuildingFormValues => ({
  name: b?.name ?? '',
  address: b?.address ?? '',
  invoiceDueDay: b?.invoiceDueDay ?? 15,
  pickupRange: [dayjs(b?.pickupFrom ?? '04:00', HM), dayjs(b?.pickupTo ?? '09:00', HM)],
  pickupCutoff: dayjs(b?.pickupCutoff ?? '21:30', HM),
  bankBin: b?.bankBin ?? '',
  bankAccountNo: b?.bankAccountNo ?? '',
  bankAccountName: b?.bankAccountName ?? '',
})

/** Chuyển giá trị form sang dữ liệu gửi API */
export const toPayload = (v: BuildingFormValues) => ({
  name: v.name.trim(),
  address: v.address?.trim() || null,
  invoiceDueDay: v.invoiceDueDay,
  pickupFrom: v.pickupRange[0].format(HM),
  pickupTo: v.pickupRange[1].format(HM),
  pickupCutoff: v.pickupCutoff.format(HM),
  bankBin: v.bankBin?.trim() || null,
  bankAccountNo: v.bankAccountNo?.trim() || null,
  bankAccountName: v.bankAccountName?.trim().toUpperCase() || null,
})
