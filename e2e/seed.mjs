// Dữ liệu cho kiểm thử giao diện (Playwright). Chỉ chạy trên DB có tên kết thúc bằng _test (resetDb tự kiểm tra).
// Chạy bởi e2e/global-setup.ts: node --env-file=backend/.env.test e2e/seed.mjs
import bcrypt from 'bcryptjs'
import { addMonths, periodOf } from '../backend/src/lib/time.js'
import { DEFAULT_PRICES } from '../backend/src/modules/billing/calculate.js'
import { prisma, resetDb } from '../backend/tests/helpers/db.js'

// Giữ đồng bộ với e2e/fixtures.ts
const PASSWORD = 'E2e-MatKhau1'
const PHONES = { manager: '0911000001', tenant: '0911000002', newcomer: '0911000003' }

await resetDb()
const passwordHash = await bcrypt.hash(PASSWORD, 4)
const onboarded = { mustChangePassword: false, privacyAcceptedAt: new Date() }

const manager = await prisma.user.create({
  data: { phone: PHONES.manager, fullName: 'Quản lý Kiểm Thử', role: 'MANAGER', passwordHash, ...onboarded },
})
const tenant = await prisma.user.create({
  data: { phone: PHONES.tenant, fullName: 'Nguyễn Thu Hà', role: 'TENANT', passwordHash, ...onboarded },
})
// Người mới: lần đầu đăng nhập phải đồng ý quyền riêng tư và đổi mật khẩu tạm
const newcomer = await prisma.user.create({
  data: { phone: PHONES.newcomer, fullName: 'Trần Văn Mới', role: 'TENANT', passwordHash, mustChangePassword: true },
})

// Giờ chốt 23:59 để bài lịch lấy xe không phụ thuộc giờ chạy test
const building = await prisma.building.create({
  data: { name: 'Tòa kiểm thử', invoiceDueDay: 15, pickupFrom: '04:00', pickupTo: '09:00', pickupCutoff: '23:59' },
})
await prisma.buildingManager.create({ data: { buildingId: building.id, userId: manager.id } })

const start = addMonths(periodOf(), -1)
await prisma.servicePrice.createMany({
  data: Object.entries(DEFAULT_PRICES).map(([code, unitPrice]) => ({
    buildingId: building.id,
    code,
    unitPrice,
    validFrom: start,
  })),
})

async function rentRoom(code, user) {
  const room = await prisma.room.create({ data: { buildingId: building.id, code, floor: 1, status: 'OCCUPIED' } })
  const contract = await prisma.contract.create({
    data: { buildingId: building.id, roomId: room.id, representativeId: user.id, rent: 3_000_000, startDate: start },
  })
  return prisma.contractMember.create({ data: { contractId: contract.id, userId: user.id, joinedOn: start } })
}

const tenantMember = await rentRoom('P101', tenant)
await rentRoom('P102', newcomer)
await prisma.vehicle.create({
  data: {
    buildingId: building.id,
    memberId: tenantMember.id,
    ownerId: tenant.id,
    plate: '29B112345',
    description: 'Xe máy',
    status: 'APPROVED',
    approvedById: manager.id,
    approvedAt: start,
  },
})
await prisma.conversation.create({
  data: {
    buildingId: building.id,
    type: 'BUILDING',
    key: `B:${building.id}`,
    members: { create: [manager, tenant, newcomer].map((u) => ({ userId: u.id })) },
  },
})

await prisma.$disconnect()
console.log('Đã tạo dữ liệu kiểm thử giao diện')
