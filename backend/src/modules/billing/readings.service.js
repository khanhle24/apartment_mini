// Chốt số điện nước hằng tháng. docs/SPEC.md mục 3.2.
import { audit } from '../../lib/audit.js'
import { badRequest, conflict, notFound } from '../../lib/errors.js'
import { prisma } from '../../lib/prisma.js'
import { formatPeriod, periodOf, presentInPeriod } from '../../lib/time.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import { meterUsage } from './calculate.js'
import { contractsInPeriod, rebuildDraft } from './invoices.service.js'
import { loadPrices } from './pricing.js'

/** Thứ tự các lần chốt số trong một phòng: theo kỳ, cùng kỳ thì theo hợp đồng (hợp đồng sau có id lớn hơn). */
const earlier = (a, b) =>
  a.period < b.period || (a.period.getTime() === b.period.getTime() && a.contractId < b.contractId)

const previousReadingOf = (db, roomId, period, contractId) =>
  db.meterReading.findFirst({
    where: { roomId, OR: [{ period: { lt: period } }, { period, contractId: { lt: contractId } }] },
    orderBy: [{ period: 'desc' }, { contractId: 'desc' }],
  })

const laterReadingExists = async (db, roomId, period, contractId) =>
  Boolean(
    await db.meterReading.findFirst({
      where: { roomId, OR: [{ period: { gt: period } }, { period, contractId: { gt: contractId } }] },
      select: { id: true },
    }),
  )

/**
 * Bảng chốt số của một tháng: mỗi hợp đồng có người ở trong tháng một dòng (kể cả hợp đồng đã kết thúc
 * trong tháng, để chốt số cuối và lập hóa đơn cuối). Không phân trang vì mỗi phòng một dòng, bị giới hạn
 * bởi số phòng của tòa.
 */
export async function getBoard(access, { buildingId, period }) {
  assertBuildingAccess(access, buildingId)
  const contracts = await contractsInPeriod(prisma, buildingId, period)
  const roomIds = [...new Set(contracts.map((c) => c.roomId))]
  const roomReadings = roomIds.length
    ? await prisma.meterReading.findMany({
        where: { roomId: { in: roomIds } },
        select: { roomId: true, contractId: true, period: true, electricNew: true, waterNew: true },
      })
    : []

  let pricesError = null
  try {
    await loadPrices(prisma, buildingId, period)
  } catch (error) {
    pricesError = error.message
  }

  const rows = contracts.map((c) => {
    const reading = c.meterReadings[0] ?? null
    const invoice = c.invoices[0] ?? null
    const key = { period, contractId: c.id }
    const mine = roomReadings.filter((r) => r.roomId === c.roomId)
    const previous = mine.filter((r) => earlier(r, key)).sort((a, b) => (earlier(a, b) ? 1 : -1))[0] ?? null
    const hasLater = mine.some((r) => earlier(key, r))
    const issued = Boolean(invoice && invoice.status !== 'DRAFT')
    return {
      contractId: c.id,
      contractStatus: c.status,
      room: c.room,
      representative: c.representative,
      rent: c.rent,
      people: c.members.filter((m) => presentInPeriod(m, period)).length,
      previous: previous && { electric: previous.electricNew, water: previous.waterNew, period: previous.period },
      reading: reading && {
        id: reading.id,
        electricOld: reading.electricOld,
        electricNew: reading.electricNew,
        waterOld: reading.waterOld,
        waterNew: reading.waterNew,
        electricUsed: reading.electricUsed,
        waterUsed: reading.waterUsed,
        meterReplaced: reading.meterReplaced,
        replacement: reading.replacement,
        note: reading.note,
      },
      invoice,
      // Sửa được khi chưa phát hành và chưa có chỉ số kỳ sau cùng phòng
      editable: !issued && !hasLater,
      state: invoice ? (issued ? 'ISSUED' : 'DRAFT') : reading ? 'READY' : 'NO_READING',
    }
  })

  const count = (state) => rows.filter((r) => r.state === state).length
  return {
    period,
    pricesError,
    rows,
    summary: {
      total: rows.length,
      noReading: count('NO_READING'),
      ready: count('READY'),
      draft: count('DRAFT'),
      issued: count('ISSUED'),
    },
  }
}

const replacementOf = (value) => (value ? { oldFinal: value.oldFinal, newStart: value.newStart } : undefined)

/**
 * Lưu chỉ số của một hợp đồng trong kỳ. Số cũ luôn lấy từ lần chốt trước ở cùng phòng (không cho sửa);
 * phòng chưa có chỉ số nào thì bắt buộc nhập số cũ. Hóa đơn nháp của kỳ tự tính lại.
 */
export async function saveReading(req, input) {
  const { contractId, period, note } = input
  if (period > periodOf()) throw badRequest('Chưa đến kỳ này, không chốt số trước được')

  return prisma.$transaction(async (tx) => {
    const contract = await tx.contract.findUnique({
      where: { id: contractId },
      include: { members: true, room: { select: { id: true, code: true } } },
    })
    if (!contract) throw notFound('Không tìm thấy hợp đồng')
    assertBuildingAccess(req.access, contract.buildingId)
    if (!contract.members.some((m) => presentInPeriod(m, period))) {
      throw badRequest('Hợp đồng này không có người ở trong kỳ đã chọn')
    }

    const invoice = await tx.invoice.findFirst({ where: { contractId, period, status: { not: 'CANCELLED' } } })
    if (invoice && invoice.status !== 'DRAFT') {
      throw conflict('Hóa đơn kỳ này đã phát hành. Hãy hủy hóa đơn trước nếu cần sửa chỉ số.')
    }
    if (await laterReadingExists(tx, contract.roomId, period, contractId)) {
      throw conflict('Phòng này đã có chỉ số của kỳ sau nên không sửa hay thêm chỉ số kỳ này được.')
    }

    const previous = await previousReadingOf(tx, contract.roomId, period, contractId)
    let electricOld = previous?.electricNew
    let waterOld = previous?.waterNew
    if (!previous) {
      // Lần chốt đầu tiên của phòng: số cũ do quản lý nhập. Sửa lại lần chốt này thì mặc định giữ số cũ đã nhập.
      const existing = await tx.meterReading.findUnique({ where: { contractId_period: { contractId, period } } })
      electricOld = input.electricOld ?? existing?.electricOld
      waterOld = input.waterOld ?? existing?.waterOld
      if (electricOld == null || waterOld == null) {
        throw badRequest('Phòng chưa có chỉ số nào. Hãy nhập số cũ (số đồng hồ lúc người thuê bắt đầu ở).')
      }
    }

    let electricUsed, waterUsed
    try {
      electricUsed = meterUsage({
        label: 'điện',
        oldValue: electricOld,
        newValue: input.electricNew,
        replacement: input.electricReplacement,
      })
      waterUsed = meterUsage({
        label: 'nước',
        oldValue: waterOld,
        newValue: input.waterNew,
        replacement: input.waterReplacement,
      })
    } catch (error) {
      throw badRequest(error.message)
    }
    const electricReplacement = replacementOf(input.electricReplacement)
    const waterReplacement = replacementOf(input.waterReplacement)
    const meterReplaced = Boolean(electricReplacement || waterReplacement)
    const data = {
      roomId: contract.roomId,
      electricOld,
      electricNew: input.electricNew,
      waterOld,
      waterNew: input.waterNew,
      electricUsed,
      waterUsed,
      meterReplaced,
      replacement: meterReplaced ? { electric: electricReplacement, water: waterReplacement } : null,
      note: note ?? null,
      recordedById: req.access.userId,
    }
    const reading = await tx.meterReading.upsert({
      where: { contractId_period: { contractId, period } },
      create: { ...data, contractId, period },
      update: { ...data, replacement: data.replacement ?? undefined },
    })
    if (!meterReplaced) await tx.meterReading.update({ where: { id: reading.id }, data: { replacement: null } })
    if (invoice) await rebuildDraft(tx, invoice.id)

    await audit(req, 'BILLING_READING_SAVED', {
      entity: 'MeterReading',
      entityId: reading.id,
      buildingId: contract.buildingId,
      meta: { room: contract.room.code, period: formatPeriod(period), electricUsed, waterUsed, meterReplaced },
      tx,
    })
    return { id: reading.id, electricOld, waterOld, electricUsed, waterUsed }
  })
}
