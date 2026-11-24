// Hợp đồng, thành viên (lượt ở), tiền cọc, báo chuyển đi, bàn giao — docs/SPEC.md mục 2.
import { audit } from '../../lib/audit.js'
import { badRequest, conflict, forbidden, notFound } from '../../lib/errors.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import { vnToday } from '../../lib/time.js'
import { assertBuildingAccess } from '../../middleware/auth.js'
import {
  applyMoveOutLimit,
  cancelBuyerReservations,
  liftMoveOutLimit,
  withdrawSellerListings,
} from '../market/market.service.js'
import { dropFutureRegistrations } from '../pickups/pickups.service.js'
import { createAccount } from '../users/users.service.js'

const DAY = 24 * 60 * 60 * 1000

const MEMBER_SELECT = {
  id: true,
  joinedOn: true,
  plannedLeaveOn: true,
  leftOn: true,
  status: true,
  user: { select: { id: true, fullName: true, phone: true, email: true, isActive: true, lastLoginAt: true } },
}

const CONTRACT_INCLUDE = {
  room: { select: { id: true, code: true, floor: true } },
  representative: { select: { id: true, fullName: true, phone: true } },
  members: { select: MEMBER_SELECT, orderBy: [{ status: 'asc' }, { joinedOn: 'asc' }] },
  deposit: { include: { deductions: { orderBy: { id: 'asc' } } } },
}

// ───────────────────────────── Đọc ─────────────────────────────

export async function getContractOrThrow(access, id, db = prisma) {
  const contract = await db.contract.findUnique({ where: { id }, include: CONTRACT_INCLUDE })
  if (!contract) throw notFound('Không tìm thấy hợp đồng')
  assertBuildingAccess(access, contract.buildingId)
  return contract
}

/** Danh sách hợp đồng có phân trang; tìm theo mã phòng, tên, hoặc SĐT (chỉ khi ô tìm toàn là số). */
export async function listContracts(access, { buildingId, status, q, ...pagination }) {
  assertBuildingAccess(access, buildingId)
  const needle = q?.trim()
  // "P301" không được so với SĐT (sẽ khớp mọi số có "301"); chỉ tìm SĐT khi người dùng gõ số
  const phoneDigits = needle && /^[\d\s.+]+$/.test(needle) ? needle.replace(/\D/g, '') : ''
  return paginate(
    prisma.contract,
    {
      where: {
        buildingId,
        ...(status && { status }),
        ...(needle && {
          OR: [
            { room: { code: { contains: needle.replace(/\s+/g, ''), mode: 'insensitive' } } },
            { members: { some: { user: { fullName: { contains: needle, mode: 'insensitive' } } } } },
            ...(phoneDigits.length >= 3 ? [{ members: { some: { user: { phone: { contains: phoneDigits } } } } }] : []),
          ],
        }),
      },
      include: CONTRACT_INCLUDE,
      orderBy: [{ status: 'asc' }, { room: { code: 'asc' } }],
    },
    pagination,
  )
}

// ───────────────────────── Tạo hợp đồng ─────────────────────────

/**
 * Tìm hoặc tạo tài khoản người thuê theo SĐT.
 *  - SĐT chưa có tài khoản: tạo mới với mật khẩu tạm.
 *  - Người thuê cũ đã chuyển đi hẳn: dùng lại tài khoản (giữ lịch sử hóa đơn cũ), không cấp mật khẩu mới.
 *  - Đang ở phòng khác, hoặc là tài khoản quản lý/admin: báo lỗi.
 */
async function resolveTenant(tx, { fullName, phone, email }) {
  const existing = await tx.user.findUnique({
    where: { phone },
    include: {
      memberships: {
        where: { status: { not: 'LEFT' } },
        include: { contract: { select: { room: { select: { code: true } } } } },
      },
    },
  })
  if (!existing) {
    const { user, tempPassword } = await createAccount(tx, { fullName, phone, email, role: 'TENANT' })
    return { user, tempPassword }
  }
  if (existing.role !== 'TENANT')
    throw conflict(`SĐT ${phone} là tài khoản quản lý/admin, không thêm làm người thuê được`)
  if (existing.memberships.length) {
    throw conflict(`${existing.fullName} (${phone}) đang ở phòng ${existing.memberships[0].contract.room.code}`)
  }
  if (!existing.isActive) throw conflict(`Tài khoản ${phone} đang bị khóa. Mở khóa trước khi thêm vào hợp đồng.`)
  return { user: existing, tempPassword: null, returning: true }
}

export async function createContract(req, input) {
  return prisma.$transaction((tx) => createContractInTx(tx, req, input))
}

/** Tạo hợp đồng trong một transaction có sẵn (dùng chung cho tạo tay và nhập Excel). */
export async function createContractInTx(tx, req, input) {
  const { roomId, members, deposit, ...terms } = input
  const repCount = members.filter((m) => m.isRepresentative).length
  if (repCount !== 1) throw badRequest('Chọn đúng một người đại diện')
  if (new Set(members.map((m) => m.phone)).size !== members.length) throw badRequest('Có số điện thoại bị trùng')
  if (terms.endDate && terms.endDate <= terms.startDate) throw badRequest('Ngày kết thúc phải sau ngày bắt đầu')

  const room = await tx.room.findUnique({ where: { id: roomId } })
  if (!room) throw notFound('Không tìm thấy phòng')
  assertBuildingAccess(req.access, room.buildingId)
  if (room.status !== 'VACANT') {
    throw conflict(room.status === 'OCCUPIED' ? 'Phòng đang có người thuê' : 'Phòng đang sửa chữa')
  }

  const credentials = []
  const resolved = []
  for (const m of members) {
    const r = await resolveTenant(tx, m)
    resolved.push({ ...r, isRepresentative: m.isRepresentative })
    if (r.tempPassword)
      credentials.push({ fullName: r.user.fullName, phone: r.user.phone, tempPassword: r.tempPassword })
  }
  const representative = resolved.find((r) => r.isRepresentative).user

  const contract = await tx.contract.create({
    data: {
      ...terms,
      buildingId: room.buildingId,
      roomId,
      representativeId: representative.id,
      members: { create: resolved.map((r) => ({ userId: r.user.id, joinedOn: terms.startDate })) },
      ...(deposit && { deposit: { create: deposit } }),
    },
  })
  await tx.room.update({ where: { id: roomId }, data: { status: 'OCCUPIED' } })
  await joinBuildingChat(
    tx,
    room.buildingId,
    resolved.map((r) => r.user.id),
  )
  await audit(req, 'CONTRACT_CREATED', {
    entity: 'Contract',
    entityId: contract.id,
    buildingId: room.buildingId,
    meta: { room: room.code, members: resolved.length, newAccounts: credentials.length },
    tx,
  })
  return { contract: await getContractOrThrow(req.access, contract.id, tx), credentials }
}

// ───────────────────────── Sửa điều khoản ─────────────────────────

export async function updateContract(req, id, data) {
  return prisma.$transaction(async (tx) => {
    const contract = await getContractOrThrow(req.access, id, tx)
    if (contract.status !== 'ACTIVE') throw badRequest('Hợp đồng đã kết thúc, không sửa được')
    if (data.representativeId !== undefined) {
      const member = contract.members.find((m) => m.user.id === data.representativeId && m.status !== 'LEFT')
      if (!member) throw badRequest('Người đại diện phải là thành viên đang ở trong phòng')
    }
    const endDate = data.endDate === undefined ? contract.endDate : data.endDate
    if (endDate && endDate <= contract.startDate) throw badRequest('Ngày kết thúc phải sau ngày bắt đầu')

    await tx.contract.update({ where: { id }, data })
    await audit(req, data.representativeId ? 'CONTRACT_REPRESENTATIVE_CHANGED' : 'CONTRACT_UPDATED', {
      entity: 'Contract',
      entityId: id,
      buildingId: contract.buildingId,
      meta: {
        fields: Object.keys(data),
        ...(data.rent !== undefined && { oldRent: contract.rent, newRent: data.rent }),
      },
      tx,
    })
    return getContractOrThrow(req.access, id, tx)
  })
}

// ───────────────────────── Thành viên ─────────────────────────

export async function addMember(req, contractId, { joinedOn, ...person }) {
  return prisma.$transaction(async (tx) => {
    const contract = await getContractOrThrow(req.access, contractId, tx)
    if (contract.status !== 'ACTIVE') throw badRequest('Hợp đồng đã kết thúc')
    if (joinedOn < contract.startDate) throw badRequest('Ngày vào ở không được trước ngày bắt đầu hợp đồng')
    const { user, tempPassword } = await resolveTenant(tx, person)
    await tx.contractMember.create({ data: { contractId, userId: user.id, joinedOn } })
    await joinBuildingChat(tx, contract.buildingId, [user.id])
    await audit(req, 'CONTRACT_MEMBER_ADDED', {
      entity: 'Contract',
      entityId: contractId,
      buildingId: contract.buildingId,
      meta: { userId: user.id, newAccount: Boolean(tempPassword) },
      tx,
    })
    return {
      contract: await getContractOrThrow(req.access, contractId, tx),
      credentials: tempPassword ? [{ fullName: user.fullName, phone: user.phone, tempPassword }] : [],
    }
  })
}

function findMember(contract, memberId) {
  const member = contract.members.find((m) => m.id === memberId)
  if (!member) throw notFound('Không tìm thấy thành viên trong hợp đồng')
  return member
}

/** Báo chuyển đi: cảnh báo (không chặn) nếu báo muộn hơn số ngày báo trước của hợp đồng. */
async function applyMoveOutNotice(req, tx, contract, member, plannedLeaveOn) {
  if (member.status === 'LEFT') throw badRequest('Người này đã chuyển đi')
  const today = vnToday()
  if (plannedLeaveOn < today) throw badRequest('Ngày chuyển đi không được ở quá khứ')
  if (plannedLeaveOn < member.joinedOn) throw badRequest('Ngày chuyển đi phải sau ngày vào ở')
  const daysNotice = Math.round((plannedLeaveOn - today) / DAY)
  const lateNotice = daysNotice < contract.noticeDays

  await tx.contractMember.update({ where: { id: member.id }, data: { status: 'LEAVING', plannedLeaveOn } })
  // Bài đang bán thành "Pass đồ" và không được quá ngày chuyển đi (SPEC 5.2)
  await applyMoveOutLimit(tx, { userId: member.user.id, buildingId: contract.buildingId, plannedLeaveOn })
  await audit(req, 'MOVE_OUT_NOTICE', {
    entity: 'ContractMember',
    entityId: member.id,
    buildingId: contract.buildingId,
    meta: { daysNotice, required: contract.noticeDays, lateNotice },
    tx,
  })
  return { lateNotice, daysNotice, requiredDays: contract.noticeDays }
}

export async function setMoveOutNotice(req, contractId, memberId, plannedLeaveOn) {
  return prisma.$transaction(async (tx) => {
    const contract = await getContractOrThrow(req.access, contractId, tx)
    const notice = await applyMoveOutNotice(req, tx, contract, findMember(contract, memberId), plannedLeaveOn)
    return { contract: await getContractOrThrow(req.access, contractId, tx), notice }
  })
}

export async function cancelMoveOutNotice(req, contractId, memberId) {
  return prisma.$transaction(async (tx) => {
    const contract = await getContractOrThrow(req.access, contractId, tx)
    const member = findMember(contract, memberId)
    if (member.status !== 'LEAVING') throw badRequest('Người này chưa báo chuyển đi')
    await tx.contractMember.update({ where: { id: memberId }, data: { status: 'ACTIVE', plannedLeaveOn: null } })
    await liftMoveOutLimit(tx, { userId: member.user.id, buildingId: contract.buildingId })
    await audit(req, 'MOVE_OUT_NOTICE_CANCELLED', {
      entity: 'ContractMember',
      entityId: memberId,
      buildingId: contract.buildingId,
      tx,
    })
    return getContractOrThrow(req.access, contractId, tx)
  })
}

/**
 * Bàn giao (một người rời phòng) — mọi bước trong MỘT transaction:
 * kết thúc lượt ở, khóa xe, gỡ bài chợ đang mở, rời nhóm chat tòa.
 * Người đại diện rời đi mà phòng còn người → bắt buộc chọn đại diện mới.
 * Người cuối cùng rời đi → hợp đồng kết thúc, phòng về Trống.
 * (Chỉ số cuối + hóa đơn cuối sẽ nối vào ở giai đoạn 2.)
 */
export async function handover(req, contractId, memberId, { leftOn, newRepresentativeId }) {
  return prisma.$transaction(async (tx) => {
    const contract = await getContractOrThrow(req.access, contractId, tx)
    if (contract.status !== 'ACTIVE') throw badRequest('Hợp đồng đã kết thúc')
    const member = findMember(contract, memberId)
    if (member.status === 'LEFT') throw badRequest('Người này đã chuyển đi')
    if (leftOn > vnToday()) throw badRequest('Chỉ bàn giao vào hôm nay hoặc ghi lại ngày đã rời trong quá khứ')
    if (leftOn < member.joinedOn) throw badRequest('Ngày rời đi không được trước ngày vào ở')

    const remaining = contract.members.filter((m) => m.status !== 'LEFT' && m.id !== memberId)
    const isRepresentative = contract.representativeId === member.user.id
    if (isRepresentative && remaining.length) {
      if (!newRepresentativeId) throw badRequest('Người này là đại diện phòng. Hãy chọn người đại diện mới.')
      if (!remaining.some((m) => m.user.id === newRepresentativeId)) {
        throw badRequest('Người đại diện mới phải là thành viên còn ở lại')
      }
    }

    const now = new Date()
    const userId = member.user.id
    await tx.contractMember.update({ where: { id: memberId }, data: { status: 'LEFT', leftOn } })
    // Chuyển đi thì không nhận thông báo đẩy nữa (SPEC mục 9)
    await tx.pushSubscription.deleteMany({ where: { userId } })
    const vehicles = await tx.vehicle.updateMany({
      where: { memberId, status: { in: ['PENDING', 'APPROVED'] } },
      data: { status: 'INACTIVE', deactivatedAt: now },
    })
    await dropFutureRegistrations(tx, { userId })
    // Hạ bài đang bán (hủy đặt giữ trên đó) và giải phóng số lượng người này đang giữ của người khác
    const listings = { count: await withdrawSellerListings(tx, { userId, buildingId: contract.buildingId }) }
    await cancelBuyerReservations(tx, { userId })
    await tx.conversationMember.updateMany({
      // Rút khỏi nhóm chung và mọi cuộc chat 1-1 trong tòa
      where: { userId, leftAt: null, conversation: { buildingId: contract.buildingId } },
      data: { leftAt: now },
    })

    let contractEnded = false
    if (!remaining.length) {
      await tx.contract.update({ where: { id: contractId }, data: { status: 'ENDED', endedAt: now } })
      await tx.room.update({ where: { id: contract.roomId }, data: { status: 'VACANT' } })
      contractEnded = true
    } else if (isRepresentative) {
      await tx.contract.update({ where: { id: contractId }, data: { representativeId: newRepresentativeId } })
    }

    await audit(req, 'HANDOVER', {
      entity: 'ContractMember',
      entityId: memberId,
      buildingId: contract.buildingId,
      meta: {
        userId,
        vehiclesDeactivated: vehicles.count,
        listingsWithdrawn: listings.count,
        contractEnded,
        ...(newRepresentativeId && { newRepresentativeId }),
      },
      tx,
    })
    return { contract: await getContractOrThrow(req.access, contractId, tx), contractEnded }
  })
}

// ───────────────────────── Tiền cọc ─────────────────────────

export async function upsertDeposit(req, contractId, { amount, receivedOn }) {
  return prisma.$transaction(async (tx) => {
    const contract = await getContractOrThrow(req.access, contractId, tx)
    if (contract.deposit && contract.deposit.status !== 'HOLDING') throw badRequest('Tiền cọc đã quyết toán')
    if (contract.deposit) {
      await tx.deposit.update({ where: { contractId }, data: { amount, receivedOn } })
    } else {
      await tx.deposit.create({ data: { contractId, amount, receivedOn } })
    }
    await audit(req, contract.deposit ? 'DEPOSIT_UPDATED' : 'DEPOSIT_RECORDED', {
      entity: 'Contract',
      entityId: contractId,
      buildingId: contract.buildingId,
      meta: { amount, ...(contract.deposit && { oldAmount: contract.deposit.amount }) },
      tx,
    })
    return getContractOrThrow(req.access, contractId, tx)
  })
}

/** Quyết toán cọc khi hợp đồng đã kết thúc. Hoàn = cọc − tổng khấu trừ (không âm). Chỉ làm một lần. */
export async function settleDeposit(req, contractId, { deductions, note }) {
  return prisma.$transaction(async (tx) => {
    const contract = await getContractOrThrow(req.access, contractId, tx)
    if (contract.status !== 'ENDED') throw badRequest('Chỉ quyết toán cọc khi mọi người đã bàn giao xong')
    const deposit = contract.deposit
    if (!deposit) throw badRequest('Hợp đồng không có tiền cọc')
    if (deposit.status !== 'HOLDING') throw conflict('Tiền cọc đã được quyết toán')

    const totalDeducted = deductions.reduce((sum, d) => sum + d.amount, 0)
    if (totalDeducted > deposit.amount) throw badRequest('Tổng khấu trừ vượt quá số tiền cọc')
    const refundedAmount = deposit.amount - totalDeducted
    const status = totalDeducted === 0 ? 'REFUNDED' : refundedAmount === 0 ? 'FORFEITED' : 'PARTIAL_REFUNDED'

    await tx.deposit.update({
      where: { contractId },
      data: {
        status,
        refundedAmount,
        settledAt: new Date(),
        note: note ?? deposit.note,
        deductions: { create: deductions },
      },
    })
    await audit(req, 'DEPOSIT_SETTLED', {
      entity: 'Contract',
      entityId: contractId,
      buildingId: contract.buildingId,
      meta: { amount: deposit.amount, totalDeducted, refundedAmount, status },
      tx,
    })
    return getContractOrThrow(req.access, contractId, tx)
  })
}

// ───────────────────────── Người thuê tự xem ─────────────────────────

/** Thông tin chỗ ở của chính mình. Người đã chuyển đi xem được hợp đồng gần nhất (kết quả hoàn cọc). */
export async function myResidence(access) {
  const membership = await prisma.contractMember.findFirst({
    where: { userId: access.userId },
    orderBy: [{ leftOn: { sort: 'desc', nulls: 'first' } }, { id: 'desc' }],
    include: {
      contract: {
        include: {
          room: { select: { code: true, floor: true } },
          building: { select: { name: true, address: true } },
          representative: { select: { id: true, fullName: true } },
          members: {
            where: { status: { not: 'LEFT' } },
            select: { id: true, status: true, user: { select: { id: true, fullName: true } } },
          },
          deposit: { include: { deductions: true } },
        },
      },
    },
  })
  if (!membership) return null
  const { contract } = membership
  const isRepresentative = contract.representativeId === access.userId
  return {
    membership: {
      id: membership.id,
      status: membership.status,
      joinedOn: membership.joinedOn,
      plannedLeaveOn: membership.plannedLeaveOn,
      leftOn: membership.leftOn,
    },
    contract: {
      id: contract.id,
      status: contract.status,
      room: contract.room,
      building: contract.building,
      rent: contract.rent,
      startDate: contract.startDate,
      endDate: contract.endDate,
      noticeDays: contract.noticeDays,
      representative: contract.representative,
      roommates: contract.members.map((m) => ({ id: m.user.id, fullName: m.user.fullName, status: m.status })),
      // Tiền cọc là việc giữa chủ nhà và người đại diện
      deposit: isRepresentative ? contract.deposit : null,
    },
    isRepresentative,
  }
}

export async function myMoveOutNotice(req, plannedLeaveOn) {
  const residency = req.access.residency
  if (!residency) throw forbidden('Bạn không còn ở trong tòa')
  return prisma.$transaction(async (tx) => {
    const contract = await tx.contract.findUniqueOrThrow({
      where: { id: residency.contractId },
      include: CONTRACT_INCLUDE,
    })
    const member = findMember(contract, residency.memberId)
    return applyMoveOutNotice(req, tx, contract, member, plannedLeaveOn)
  })
}

export async function myCancelMoveOut(req) {
  const residency = req.access.residency
  if (!residency || residency.status !== 'LEAVING') throw badRequest('Bạn chưa báo chuyển đi')
  await prisma.$transaction(async (tx) => {
    await tx.contractMember.update({
      where: { id: residency.memberId },
      data: { status: 'ACTIVE', plannedLeaveOn: null },
    })
    await liftMoveOutLimit(tx, { userId: req.access.userId, buildingId: residency.buildingId })
    await audit(req, 'MOVE_OUT_NOTICE_CANCELLED', {
      entity: 'ContractMember',
      entityId: residency.memberId,
      buildingId: residency.buildingId,
      tx,
    })
  })
}

// ───────────────────────── Tiện ích ─────────────────────────

/** Thêm người vào nhóm chat chung của tòa (nếu tòa đã có nhóm). */
async function joinBuildingChat(tx, buildingId, userIds) {
  const group = await tx.conversation.findFirst({ where: { buildingId, type: 'BUILDING' }, select: { id: true } })
  if (!group) return
  for (const userId of userIds) {
    const where = { conversationId_userId: { conversationId: group.id, userId } }
    const row = await tx.conversationMember.findUnique({ where, select: { leftAt: true } })
    if (!row) await tx.conversationMember.create({ data: { conversationId: group.id, userId } })
    // Quay lại sau khi đã rời: tính từ bây giờ, tin lúc vắng mặt không thành "chưa đọc"
    else if (row.leftAt) {
      await tx.conversationMember.update({
        where,
        data: { leftAt: null, joinedAt: new Date(), lastReadMessageId: null },
      })
    }
  }
}
