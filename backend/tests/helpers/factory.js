// Tạo nhanh dữ liệu cho test. Mọi người dùng mặc định đã "onboarded" (đã đồng ý quyền riêng tư, đã đổi mật khẩu).
import http from 'node:http'
import bcrypt from 'bcryptjs'
import request from 'supertest'
import { createApp } from '../../src/app.js'
import { prisma } from './db.js'

export const PASSWORD = 'MatKhau123'
let passwordHash
let phoneSeq = 0

const nextPhone = () => `09${String(10_000_000 + ++phoneSeq).slice(-8)}`

export async function createUser({ role = 'TENANT', onboarded = true, isActive = true, fullName } = {}) {
  passwordHash ??= await bcrypt.hash(PASSWORD, 4) // cost thấp cho test nhanh
  return prisma.user.create({
    data: {
      phone: nextPhone(),
      fullName: fullName ?? `${role} ${phoneSeq}`,
      role,
      isActive,
      passwordHash,
      mustChangePassword: !onboarded,
      privacyAcceptedAt: onboarded ? new Date() : null,
    },
  })
}

export const createBuilding = (name = 'Tòa test') => prisma.building.create({ data: { name } })

export async function createManager(building) {
  const user = await createUser({ role: 'MANAGER' })
  await prisma.buildingManager.create({ data: { buildingId: building.id, userId: user.id } })
  return user
}

/** Người thuê ở một phòng (tạo phòng + hợp đồng nếu chưa có). status: ACTIVE | LEAVING | LEFT */
export async function createTenant(building, { roomCode = 'P101', status = 'ACTIVE' } = {}) {
  const user = await createUser({ role: 'TENANT' })
  const room = await prisma.room.upsert({
    where: { buildingId_code: { buildingId: building.id, code: roomCode } },
    update: {},
    create: { buildingId: building.id, code: roomCode, status: 'OCCUPIED' },
  })
  const startDate = new Date(Date.UTC(2026, 0, 1))
  let contract = await prisma.contract.findFirst({ where: { roomId: room.id, status: 'ACTIVE' } })
  contract ??= await prisma.contract.create({
    data: { buildingId: building.id, roomId: room.id, representativeId: user.id, rent: 3_000_000, startDate },
  })
  await prisma.contractMember.create({
    data: {
      contractId: contract.id,
      userId: user.id,
      joinedOn: startDate,
      status,
      leftOn: status === 'LEFT' ? new Date(Date.UTC(2026, 5, 1)) : null,
    },
  })
  return user
}

/**
 * App mới (bộ đếm rate limit riêng) + agent giữ cookie.
 * Server được mở sẵn MỘT lần và dùng lại cho mọi request của client này (supertest mặc định mở và đóng
 * server cho từng request, làm cạn cổng tạm ENOBUFS trên Windows khi bộ test lớn). unref để không giữ tiến trình.
 */
export function newClient() {
  const server = http.createServer(createApp()).listen(0, '127.0.0.1')
  server.unref()
  return request.agent(server)
}

/** Đăng nhập và trả về { agent, token, auth } — auth là header Authorization dùng cho request tiếp theo. */
export async function loginAs(user, agent = newClient()) {
  const res = await agent.post('/api/auth/login').send({ phone: user.phone, password: PASSWORD })
  if (res.status !== 200) throw new Error(`Đăng nhập test thất bại: ${res.status} ${JSON.stringify(res.body)}`)
  const setCookie = res.headers['set-cookie']?.find((c) => c.startsWith('cc_refresh=')) ?? ''
  return {
    agent,
    token: res.body.accessToken,
    auth: { Authorization: `Bearer ${res.body.accessToken}` },
    /** Chuỗi "cc_refresh=..." để gửi lại thủ công (mô phỏng thiết bị/kẻ tấn công khác) */
    refreshCookie: setCookie.split(';')[0],
  }
}
