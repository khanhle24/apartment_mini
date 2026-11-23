// Nhập hàng loạt phòng + người thuê từ Excel: kiểm tra toàn bộ trước, chỉ lưu khi không còn lỗi.
import { audit } from '../../lib/audit.js'
import { badRequest } from '../../lib/errors.js'
import { normalizePhone } from '../../lib/phone.js'
import { prisma } from '../../lib/prisma.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import { createContractInTx } from '../contracts/contracts.service.js'
import { normalizeRoomCode } from '../rooms/rooms.service.js'
import { ROOM_COLUMNS, cellDate, cellDecimal, cellInt, cellText, readWorkbook } from './excel.js'

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const isX = (v) => /^(x|có|co|1|yes)$/i.test(cellText(v))
/** Tên cột như trong file mẫu, để thông báo lỗi khớp với cái người dùng nhìn thấy */
const roomHeader = (key) => ROOM_COLUMNS.find((c) => c.key === key).header.replace(' *', '')

async function parseFile(buffer) {
  try {
    return await readWorkbook(buffer)
  } catch (error) {
    throw badRequest(
      error.message?.startsWith('File') || error.message?.startsWith('Trang')
        ? error.message
        : 'Không đọc được file Excel. Hãy dùng file mẫu (.xlsx).',
    )
  }
}

/**
 * Kiểm tra file, KHÔNG ghi gì vào DB. Trả về kế hoạch nhập + danh sách lỗi theo dòng.
 */
export async function preview(access, buildingId, buffer) {
  assertBuildingAccess(access, buildingId)
  const sheet = await parseFile(buffer)
  const errors = []
  const err = (sheetName, row, message) => errors.push({ sheet: sheetName, row, message })

  const existingRooms = await prisma.room.findMany({
    where: { buildingId },
    select: { id: true, code: true, status: true },
  })
  const roomByCode = new Map(existingRooms.map((r) => [r.code, r]))

  // ── Trang Phòng
  const rooms = []
  const fileRoomCodes = new Set()
  for (const r of sheet.rooms) {
    const code = normalizeRoomCode(cellText(r.code))
    const item = {
      row: r.row,
      code,
      floor: cellInt(r.floor),
      area: cellDecimal(r.area),
      defaultRent: cellInt(r.defaultRent),
      maxPeople: cellInt(r.maxPeople),
      note: cellText(r.note) || null,
      exists: roomByCode.has(code),
    }
    if (!code) err('Phong', r.row, 'Thiếu mã phòng')
    else if (!/^[\p{L}\d.\-_/]{1,20}$/u.test(code)) err('Phong', r.row, `Mã phòng "${code}" không hợp lệ`)
    else if (fileRoomCodes.has(code)) err('Phong', r.row, `Mã phòng ${code} bị lặp trong file`)
    for (const key of ['floor', 'area', 'defaultRent', 'maxPeople']) {
      if (Number.isNaN(item[key])) {
        err('Phong', r.row, `Cột "${roomHeader(key)}" phải là số${key === 'area' ? '' : ' nguyên'}`)
      }
    }
    fileRoomCodes.add(code)
    rooms.push(item)
  }

  // ── Trang Người thuê: gom theo phòng
  const groups = new Map()
  const phonesInFile = new Map()
  const emailsInFile = new Map()
  for (const r of sheet.tenants) {
    const roomCode = normalizeRoomCode(cellText(r.roomCode))
    const phone = normalizePhone(cellText(r.phone))
    const email = cellText(r.email).toLowerCase() || null
    const member = {
      row: r.row,
      fullName: cellText(r.fullName),
      phone,
      email,
      isRepresentative: isX(r.isRepresentative),
    }
    if (!roomCode) err('NguoiThue', r.row, 'Thiếu mã phòng')
    if (member.fullName.length < 2) err('NguoiThue', r.row, 'Thiếu họ tên')
    if (!phone) err('NguoiThue', r.row, `Số điện thoại "${cellText(r.phone)}" không hợp lệ`)
    else if (phonesInFile.has(phone)) err('NguoiThue', r.row, `SĐT ${phone} trùng với dòng ${phonesInFile.get(phone)}`)
    else phonesInFile.set(phone, r.row)
    if (email && !EMAIL_RE.test(email)) err('NguoiThue', r.row, `Email "${email}" không hợp lệ`)
    else if (email && emailsInFile.has(email)) {
      err(
        'NguoiThue',
        r.row,
        `Email ${email} trùng với dòng ${emailsInFile.get(email)} (mỗi người cần email riêng hoặc để trống)`,
      )
    } else if (email) emailsInFile.set(email, r.row)

    if (!groups.has(roomCode)) groups.set(roomCode, { roomCode, members: [], rows: [] })
    const g = groups.get(roomCode)
    g.members.push(member)
    g.rows.push(r)
  }

  // Người đã có tài khoản: đang ở nơi khác / là quản lý → lỗi; đã chuyển đi → dùng lại
  const phones = [...phonesInFile.keys()]
  const existingUsers = await prisma.user.findMany({
    where: { phone: { in: phones } },
    select: {
      phone: true,
      role: true,
      isActive: true,
      memberships: {
        where: { status: { not: 'LEFT' } },
        select: { contract: { select: { room: { select: { code: true } } } } },
      },
    },
  })
  const userByPhone = new Map(existingUsers.map((u) => [u.phone, u]))
  const existingEmails = new Set(
    (
      await prisma.user.findMany({
        where: { email: { in: [...groups.values()].flatMap((g) => g.members.map((m) => m.email)).filter(Boolean) } },
        select: { email: true },
      })
    ).map((u) => u.email),
  )

  const contracts = []
  for (const g of groups.values()) {
    if (!g.roomCode) continue
    const reps = g.members.filter((m) => m.isRepresentative)
    const firstRow = g.members[0].row
    const known = roomByCode.get(g.roomCode)
    if (!known && !fileRoomCodes.has(g.roomCode)) {
      err('NguoiThue', firstRow, `Phòng ${g.roomCode} chưa có — thêm vào trang "Phong" hoặc tạo phòng trước`)
    } else if (known && known.status !== 'VACANT') {
      err(
        'NguoiThue',
        firstRow,
        `Phòng ${g.roomCode} đang ${known.status === 'OCCUPIED' ? 'có người thuê' : 'sửa chữa'}`,
      )
    }
    if (reps.length !== 1)
      err(
        'NguoiThue',
        firstRow,
        `Phòng ${g.roomCode} cần đúng một người ghi "x" ở cột Đại diện (đang có ${reps.length})`,
      )

    const repRecord = g.rows.find((r) => isX(r.isRepresentative)) ?? g.rows[0]
    const rent = cellInt(repRecord.rent)
    const startDate = cellDate(repRecord.startDate)
    const depositAmount = cellInt(repRecord.deposit)
    const depositDate = cellDate(repRecord.depositDate)
    const noticeDays = cellInt(repRecord.noticeDays)
    if (rent == null || Number.isNaN(rent))
      err('NguoiThue', repRecord.row, `Phòng ${g.roomCode}: thiếu hoặc sai giá thuê`)
    if (!startDate) err('NguoiThue', repRecord.row, `Phòng ${g.roomCode}: thiếu hoặc sai ngày bắt đầu (DD/MM/YYYY)`)
    if (Number.isNaN(depositAmount)) err('NguoiThue', repRecord.row, `Phòng ${g.roomCode}: tiền cọc phải là số`)
    if (depositDate === undefined) err('NguoiThue', repRecord.row, `Phòng ${g.roomCode}: ngày nhận cọc sai định dạng`)
    if (Number.isNaN(noticeDays) || (noticeDays != null && noticeDays > 365))
      err('NguoiThue', repRecord.row, 'Số ngày báo trước không hợp lệ')

    for (const m of g.members) {
      const user = m.phone && userByPhone.get(m.phone)
      m.returning = false
      if (user) {
        if (user.role !== 'TENANT') err('NguoiThue', m.row, `SĐT ${m.phone} là tài khoản quản lý/admin`)
        else if (user.memberships.length)
          err('NguoiThue', m.row, `SĐT ${m.phone} đang ở phòng ${user.memberships[0].contract.room.code}`)
        else if (!user.isActive) err('NguoiThue', m.row, `Tài khoản ${m.phone} đang bị khóa`)
        else m.returning = true
      } else if (m.email && existingEmails.has(m.email)) {
        err('NguoiThue', m.row, `Email ${m.email} đã thuộc tài khoản khác`)
      }
    }

    contracts.push({
      roomCode: g.roomCode,
      rent,
      startDate,
      noticeDays: noticeDays ?? 30,
      deposit: depositAmount ? { amount: depositAmount, receivedOn: depositDate ?? startDate } : null,
      members: g.members,
    })
  }

  if (!rooms.length && !contracts.length) err('-', 0, 'File không có dữ liệu để nhập')
  errors.sort((a, b) => a.sheet.localeCompare(b.sheet) || a.row - b.row)
  return {
    rooms,
    contracts,
    errors,
    summary: {
      newRooms: rooms.filter((r) => !r.exists).length,
      existingRooms: rooms.filter((r) => r.exists).length,
      contracts: contracts.length,
      people: contracts.reduce((n, c) => n + c.members.length, 0),
      newAccounts: contracts.reduce((n, c) => n + c.members.filter((m) => !m.returning).length, 0),
      errors: errors.length,
    },
  }
}

/** Kiểm tra lại rồi lưu tất cả trong MỘT transaction: lỗi ở bất kỳ đâu thì không lưu gì. */
export async function commit(req, buildingId, buffer) {
  const plan = await preview(req.access, buildingId, buffer)
  if (plan.errors.length) throw badRequest(`File còn ${plan.errors.length} lỗi, chưa nhập`, plan.errors)

  const credentials = await prisma.$transaction(
    async (tx) => {
      const codeToId = new Map(
        (await tx.room.findMany({ where: { buildingId }, select: { id: true, code: true } })).map((r) => [
          r.code,
          r.id,
        ]),
      )
      for (const r of plan.rooms.filter((room) => !room.exists)) {
        const room = await tx.room.create({
          data: {
            buildingId,
            code: r.code,
            floor: r.floor,
            area: r.area,
            defaultRent: r.defaultRent,
            maxPeople: r.maxPeople,
            note: r.note,
          },
        })
        codeToId.set(room.code, room.id)
      }
      const all = []
      for (const c of plan.contracts) {
        const { credentials: created } = await createContractInTx(tx, req, {
          roomId: codeToId.get(c.roomCode),
          rent: c.rent,
          startDate: c.startDate,
          noticeDays: c.noticeDays,
          ...(c.deposit && { deposit: c.deposit }),
          members: c.members.map((m) => ({
            fullName: m.fullName,
            phone: m.phone,
            email: m.email,
            isRepresentative: m.isRepresentative,
          })),
        })
        all.push(...created.map((cred) => ({ ...cred, roomCode: c.roomCode })))
      }
      await audit(req, 'BULK_IMPORT', { buildingId, meta: plan.summary, tx })
      return all
    },
    // Băm mật khẩu cho hàng trăm tài khoản mất thời gian: nới giới hạn transaction
    { timeout: 180_000, maxWait: 10_000 },
  )
  return { summary: plan.summary, credentials }
}
