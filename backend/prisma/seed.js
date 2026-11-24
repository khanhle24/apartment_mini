// Dữ liệu mẫu cho môi trường phát triển. Chạy: npm run db:seed (chạy lại nhiều lần vẫn an toàn).
// Mọi tài khoản mẫu dùng chung mật khẩu SEED_PASSWORD trong backend/.env và bị bắt đổi ở lần đăng nhập đầu.
import bcrypt from 'bcryptjs'
import { PrismaClient } from '@prisma/client'
import { DEFAULT_PRICES } from '../src/modules/billing/calculate.js'
import { periodOf } from '../src/lib/time.js'

const prisma = new PrismaClient()
const password = process.env.SEED_PASSWORD
if (!password) throw new Error('Thiếu SEED_PASSWORD trong backend/.env')

// Kỳ hiện tại theo giờ Việt Nam (ngày 1 của tháng)
const firstOfMonth = () => periodOf()

async function upsertUser(phone, fullName, role) {
  const passwordHash = await bcrypt.hash(password, 10)
  return prisma.user.upsert({
    where: { phone },
    update: {},
    create: { phone, fullName, role, passwordHash, mustChangePassword: true },
  })
}

async function main() {
  const admin = await upsertUser('0900000001', 'Quản trị hệ thống', 'ADMIN')
  const manager = await upsertUser('0900000002', 'Quản lý tòa', 'MANAGER')
  const tenantA = await upsertUser('0900000003', 'Người thuê A', 'TENANT')
  const tenantB = await upsertUser('0900000004', 'Người thuê B', 'TENANT')

  // Theo quy định của tòa thật (CLAUDE.md): hạn thanh toán ngày 15, lấy xe 04:00–09:00
  const buildingSettings = { invoiceDueDay: 15, pickupFrom: '04:00', pickupTo: '09:00' }
  let building = await prisma.building.findFirst({ where: { name: 'Chung cư mini (tòa mẫu)' } })
  building = building
    ? await prisma.building.update({ where: { id: building.id }, data: buildingSettings })
    : await prisma.building.create({
        data: {
          name: 'Chung cư mini (tòa mẫu)',
          address: 'Cập nhật địa chỉ trong phần Cài đặt tòa',
          ...buildingSettings,
        },
      })

  await prisma.buildingManager.upsert({
    where: { buildingId_userId: { buildingId: building.id, userId: manager.id } },
    update: {},
    create: { buildingId: building.id, userId: manager.id },
  })

  // Đơn giá mặc định
  const validFrom = firstOfMonth()
  for (const [code, unitPrice] of Object.entries(DEFAULT_PRICES)) {
    const exists = await prisma.servicePrice.findFirst({ where: { buildingId: building.id, code } })
    if (!exists) await prisma.servicePrice.create({ data: { buildingId: building.id, code, unitPrice, validFrom } })
  }

  // Phòng mẫu
  const roomCodes = ['P101', 'P102', 'P201', 'P202', 'P301', 'P302']
  for (const code of roomCodes) {
    await prisma.room.upsert({
      where: { buildingId_code: { buildingId: building.id, code } },
      update: {},
      create: { buildingId: building.id, code, floor: Number(code[1]), defaultRent: 3_500_000, maxPeople: 3 },
    })
  }

  // Phòng P301 đang thuê bởi A (đại diện) và B, có cọc
  const room = await prisma.room.findUniqueOrThrow({
    where: { buildingId_code: { buildingId: building.id, code: 'P301' } },
  })
  const hasContract = await prisma.contract.findFirst({ where: { roomId: room.id, status: 'ACTIVE' } })
  if (!hasContract) {
    await prisma.$transaction(async (tx) => {
      const contract = await tx.contract.create({
        data: {
          buildingId: building.id,
          roomId: room.id,
          representativeId: tenantA.id,
          rent: 3_500_000,
          startDate: validFrom,
          members: {
            create: [
              { userId: tenantA.id, joinedOn: validFrom },
              { userId: tenantB.id, joinedOn: validFrom },
            ],
          },
          deposit: { create: { amount: 3_500_000, receivedOn: validFrom } },
        },
        include: { members: true },
      })
      await tx.room.update({ where: { id: room.id }, data: { status: 'OCCUPIED' } })
      const memberA = contract.members.find((m) => m.userId === tenantA.id)
      await tx.vehicle.create({
        data: {
          buildingId: building.id,
          memberId: memberA.id,
          ownerId: tenantA.id,
          plate: '29B112345',
          description: 'Xe máy',
          status: 'APPROVED',
          approvedById: manager.id,
          approvedAt: new Date(),
        },
      })
    })
  }

  // Nhóm chat chung của tòa
  const group = await prisma.conversation.findFirst({ where: { buildingId: building.id, type: 'BUILDING' } })
  if (!group) {
    await prisma.conversation.create({
      data: {
        buildingId: building.id,
        type: 'BUILDING',
        key: `B:${building.id}`,
        members: { create: [manager, tenantA, tenantB].map((u) => ({ userId: u.id })) },
      },
    })
  }

  // Vài bài chợ mẫu (chỉ tạo khi tòa chưa có bài nào)
  if (!(await prisma.listing.count({ where: { buildingId: building.id } }))) {
    const day = 86_400_000
    await prisma.listing.createMany({
      data: [
        {
          sellerId: tenantA.id,
          category: 'HOUSEHOLD',
          title: 'Quạt đứng Senko còn mới 90%',
          price: 150000,
          quantity: 1,
        },
        { sellerId: tenantA.id, category: 'BOOKS', title: 'Sách luyện thi THPT (trọn bộ)', price: 0, quantity: 3 },
        { sellerId: tenantB.id, category: 'FURNITURE', title: 'Bàn học gỗ 1m2', price: 300000, quantity: 1 },
      ].map((l) => ({
        ...l,
        buildingId: building.id,
        condition: 'USED',
        description: 'Hàng mẫu để thử chức năng chợ. Nhắn tin để hẹn xem hàng.',
        expiresAt: new Date(Date.now() + 14 * day),
      })),
    })
  }

  console.log('Đã tạo dữ liệu mẫu. Tài khoản (mật khẩu = SEED_PASSWORD trong backend/.env):')
  console.table([
    { vai_tro: 'Admin', sdt: admin.phone },
    { vai_tro: 'Quản lý', sdt: manager.phone },
    { vai_tro: 'Người thuê A (đại diện P301)', sdt: tenantA.phone },
    { vai_tro: 'Người thuê B (P301)', sdt: tenantB.phone },
  ])
}

main()
  .catch((error) => {
    console.error(error)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
