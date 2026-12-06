import crypto from 'node:crypto'
import { config } from '../../config.js'
import { logger } from '../../lib/logger.js'
import { hashPassword } from '../../lib/password.js'
import { prisma } from '../../lib/prisma.js'
import { addMonths, periodOf, vnToday } from '../../lib/time.js'
import { loadAccess } from '../../middleware/auth.js'
import { DEFAULT_PRICES } from '../billing/calculate.js'
import { generateInvoices, issueAll } from '../billing/invoices.service.js'
import { markOverdueInvoices } from '../billing/overdue.service.js'
import { recordPayment } from '../billing/payments.service.js'
import { saveReading } from '../billing/readings.service.js'
import { DEMO_ACCOUNTS, DEMO_MARKER, hasDemoData } from './demo.accounts.js'

const DAY = 86_400_000
const daysAgo = (days, hour = 9) => new Date(Date.now() - days * DAY + (hour - 12) * 3_600_000)
const addDays = (date, days) => new Date(date.getTime() + days * DAY)

/** "Request" giả để gọi lại đúng service nghiệp vụ (kiểm tra quyền, tính tiền, nhật ký) như khi người dùng thao tác */
async function actAs(user) {
  return { access: await loadAccess(user), ip: '127.0.0.1', get: () => 'demo-seed', log: logger }
}

/** DB có phải của bản demo không: còn trống, hoặc đã có dấu do bản demo tạo */
async function isDemoDatabase() {
  return (await prisma.user.count()) === 0 || hasDemoData()
}

/**
 * Xóa sạch và tạo lại dữ liệu demo. Hai lớp chặn để không bao giờ xóa nhầm dữ liệu thật:
 * phải bật DEMO_MODE, và DB phải trống hoặc do chính bản demo tạo ra.
 */
export async function resetDemo() {
  if (!config.demo.enabled) throw new Error('Chỉ chạy được khi DEMO_MODE=true')
  if (!(await isDemoDatabase())) {
    throw new Error('Từ chối xóa: DB có dữ liệu không phải của bản demo. Bản demo phải dùng DB riêng.')
  }
  const tables = await prisma.$queryRaw`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
  const list = tables.map((t) => `"${t.tablename}"`).join(', ')
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`)
  // Ghi dấu ngay sau khi xóa: nếu tạo dữ liệu lỗi giữa chừng, lần làm mới sau vẫn nhận ra đây là DB demo
  await prisma.auditLog.create({ data: { action: DEMO_MARKER } })
  return seedDemo()
}

const TENANTS = [
  ['0900001001', 'Phạm Quốc Bảo'],
  ['0900001002', 'Đỗ Thị Mai'],
  ['0900001003', 'Vũ Hoàng Long'],
  ['0900001004', 'Bùi Ngọc Lan'],
  ['0900001005', 'Hoàng Đức Thắng'],
  ['0900001006', 'Ngô Thanh Tâm'],
  ['0900001007', 'Đặng Gia Huy'],
  ['0900001008', 'Lý Thu Trang'],
  ['0900001009', 'Trịnh Văn Nam'],
  ['0900001010', 'Phan Khánh Linh'],
  ['0900001011', 'Mai Anh Tuấn'],
  ['0900001012', 'Cao Bích Ngọc'],
]

/**
 * Phòng đang thuê: [mã phòng, giá thuê, chỉ số người ở trong TENANTS ('me' = tài khoản người thuê demo),
 * số tháng đã ở (1 = mới vào tháng này, chưa có hóa đơn)]
 */
const LEASES = [
  ['P101', 3_200_000, [0, 1], 11],
  ['P102', 3_200_000, [2], 8],
  ['P103', 3_500_000, [3, 4], 10],
  ['P201', 3_800_000, ['me', 5], 9],
  ['P202', 3_500_000, [6], 6],
  ['P301', 3_800_000, [7, 8], 5],
  ['P303', 4_200_000, [9], 7],
  ['P401', 4_500_000, [10], 3],
  ['P402', 4_500_000, [11], 1],
]
// Số tháng có hóa đơn (bảng tổng quan vẽ doanh thu 6 tháng gần nhất)
const INVOICE_MONTHS = 6

export async function seedDemo() {
  const passwordHash = await hashPassword(crypto.randomBytes(24).toString('base64url')) // Không ai biết: chỉ vào bằng nút
  const onboarded = { passwordHash, mustChangePassword: false, privacyAcceptedAt: daysAgo(100) }
  const createUser = (phone, fullName, role) =>
    prisma.user.create({ data: { phone, fullName, role, ...onboarded, createdAt: daysAgo(100) } })

  await createUser(DEMO_ACCOUNTS.ADMIN.phone, DEMO_ACCOUNTS.ADMIN.fullName, 'ADMIN')
  const manager = await createUser(DEMO_ACCOUNTS.MANAGER.phone, DEMO_ACCOUNTS.MANAGER.fullName, 'MANAGER')
  const me = await createUser(DEMO_ACCOUNTS.TENANT.phone, DEMO_ACCOUNTS.TENANT.fullName, 'TENANT')
  const tenants = []
  for (const [phone, name] of TENANTS) tenants.push(await createUser(phone, name, 'TENANT'))
  const person = (ref) => (ref === 'me' ? me : tenants[ref])

  const building = await prisma.building.create({
    data: {
      name: 'Tòa demo Chung Cư Mini',
      address: 'Địa chỉ minh họa — dữ liệu giả',
      invoiceDueDay: 15,
      pickupFrom: '04:00',
      pickupTo: '09:00',
    },
  })
  await prisma.buildingManager.create({ data: { buildingId: building.id, userId: manager.id } })

  const current = periodOf()
  const firstPeriod = addMonths(current, -12)
  await prisma.servicePrice.createMany({
    data: Object.entries(DEFAULT_PRICES).map(([code, unitPrice]) => ({
      buildingId: building.id,
      code,
      unitPrice,
      validFrom: firstPeriod,
    })),
  })

  // 12 phòng, 4 tầng; P203 đang sửa, P302 và P403 còn trống
  const rooms = {}
  for (const floor of [1, 2, 3, 4]) {
    for (const n of [1, 2, 3]) {
      const code = `P${floor}0${n}`
      rooms[code] = await prisma.room.create({
        data: {
          buildingId: building.id,
          code,
          floor,
          area: 20 + n * 4,
          defaultRent: 3_000_000 + floor * 200_000 + n * 100_000,
          maxPeople: n === 3 ? 4 : 3,
          status: code === 'P203' ? 'MAINTENANCE' : 'VACANT',
          note: code === 'P203' ? 'Đang sơn lại tường, dự kiến xong cuối tháng' : null,
        },
      })
    }
  }

  // Hợp đồng, người ở, cọc
  const contracts = []
  for (const [code, rent, refs, months] of LEASES) {
    const start = addMonths(current, 1 - months)
    const members = refs.map(person)
    const contract = await prisma.contract.create({
      data: {
        buildingId: building.id,
        roomId: rooms[code].id,
        representativeId: members[0].id,
        rent,
        startDate: start,
        endDate: addMonths(start, 12),
        createdAt: start,
        members: { create: members.map((u) => ({ userId: u.id, joinedOn: start })) },
        deposit: { create: { amount: rent, receivedOn: start } },
      },
      include: { members: true },
    })
    await prisma.room.update({ where: { id: rooms[code].id }, data: { status: 'OCCUPIED' } })
    contracts.push({ code, contract, members, months })
  }
  const leaseOf = (code) => contracts.find((c) => c.code === code)

  // Xe: phần lớn đã duyệt, một xe chờ quản lý duyệt
  const plates = ['29B112345', '29H156789', '30F123456', '29C198765', '29D145678', '29B287654', '29E176543']
  const vehicles = []
  for (const [i, { contract, members }] of contracts.slice(0, 7).entries()) {
    const owner = members[0]
    const member = contract.members.find((m) => m.userId === owner.id)
    const pending = i === 2
    vehicles.push(
      await prisma.vehicle.create({
        data: {
          buildingId: building.id,
          memberId: member.id,
          ownerId: owner.id,
          plate: plates[i],
          description: i % 3 === 0 ? 'Xe máy Honda Vision, màu trắng' : 'Xe máy Yamaha, màu đen',
          status: pending ? 'PENDING' : 'APPROVED',
          approvedById: pending ? null : manager.id,
          approvedAt: pending ? null : daysAgo(60),
          createdAt: pending ? daysAgo(1) : daysAgo(70),
        },
      }),
    )
  }

  // Chốt số và hóa đơn 6 tháng gần nhất qua đúng service tính tiền: các tháng trước đã thu đủ, tháng này đang thu.
  // Tháng này phát hành sớm để bảng tổng quan có số liệu ngay khi người xem mở.
  const staff = await actAs(manager)
  const meter = Object.fromEntries(contracts.map(({ code }, i) => [code, { e: 1200 + i * 431, w: 80 + i * 17 }]))
  const read = new Set() // phòng đã có lần chốt số đầu tiên
  const mod = (n, m) => ((n % m) + m) % m // offset âm: không để số dùng bị âm
  for (let offset = 1 - INVOICE_MONTHS; offset <= 0; offset++) {
    const period = addMonths(current, offset)
    for (const [i, { code, contract, months }] of contracts.entries()) {
      if (addMonths(current, 1 - months) > period) continue
      const m = meter[code]
      const first = !read.has(code)
      read.add(code)
      // Mùa nóng dùng điện nhiều hơn: số dùng đổi theo tháng
      const electricNew = m.e + 70 + mod(i * 37 + offset * 23, 110)
      const waterNew = m.w + 3 + mod(i + offset, 5)
      await saveReading(staff, {
        contractId: contract.id,
        period,
        ...(first ? { electricOld: m.e, waterOld: m.w } : {}),
        electricNew,
        waterNew,
      })
      meter[code] = { e: electricNew, w: waterNew }
    }
    await generateInvoices(staff, { buildingId: building.id, period })
    await issueAll(staff, { buildingId: building.id, period })
  }

  const invoices = await prisma.invoice.findMany({
    where: { buildingId: building.id },
    include: { room: { select: { code: true } } },
    orderBy: { id: 'asc' },
  })
  const lastPeriod = current
  for (const invoice of invoices) {
    const code = invoice.room.code
    const isLast = invoice.period.getTime() === lastPeriod.getTime()
    if (!isLast) {
      await recordPayment(staff, invoice.id, { amount: invoice.total, method: 'BANK_TRANSFER' })
    } else if (['P101', 'P103', 'P202', 'P401'].includes(code)) {
      await recordPayment(staff, invoice.id, {
        amount: invoice.total,
        method: code === 'P202' ? 'CASH' : 'BANK_TRANSFER',
      })
    } else if (code === 'P301') {
      // Thu một phần bằng tiền mặt
      await recordPayment(staff, invoice.id, { amount: Math.round(invoice.total / 2 / 1000) * 1000, method: 'CASH' })
    } else if (code === 'P102') {
      // Người thuê báo đã chuyển khoản, chờ quản lý xác nhận
      const tenantReq = await actAs(leaseOf('P102').members[0])
      await recordPayment(tenantReq, invoice.id, {
        amount: invoice.total,
        method: 'BANK_TRANSFER',
        note: 'Đã chuyển qua app ngân hàng',
      })
    }
    // P201 (tài khoản demo) và P303 còn nợ: người xem tự thử "Báo đã chuyển khoản"
  }
  await markOverdueInvoices()

  // Người thuê P303 đã báo chuyển đi cuối tháng (có bài "Pass đồ" ở chợ)
  await prisma.contractMember.updateMany({
    where: { contractId: leaseOf('P303').contract.id },
    data: { status: 'LEAVING', plannedLeaveOn: addDays(vnToday(), 25) },
  })

  // Lịch lấy xe ngày mai
  const tomorrow = addDays(vnToday(), 1)
  for (const [i, time] of ['05:30', '06:15', '07:00'].entries()) {
    const v = vehicles.filter((x) => x.status === 'APPROVED')[i + 1]
    await prisma.pickupRegistration.create({
      data: { buildingId: building.id, vehicleId: v.id, userId: v.ownerId, date: tomorrow, time },
    })
  }

  // Thông báo của tòa
  await prisma.announcement.createMany({
    data: [
      {
        title: 'Lịch cắt nước bảo trì bể chứa',
        body: 'Thứ Bảy tuần này từ 8:00 đến 11:00 tòa nhà tạm ngừng cấp nước để vệ sinh bể chứa. Mọi người chủ động trữ nước trước nhé.',
        pinned: true,
        createdAt: daysAgo(2),
      },
      {
        title: 'Nhắc nhở để xe đúng vị trí',
        body: 'Xe máy để sát tường bên trái, chừa lối đi ở giữa. Xe đạp điện sạc ở khu ổ cắm riêng cạnh cầu thang, không kéo dây từ phòng xuống.',
        pinned: false,
        createdAt: daysAgo(9),
      },
      {
        title: 'Phun thuốc diệt muỗi toàn tòa',
        body: 'Sáng Chủ nhật 7:30 có đội phun thuốc diệt muỗi ở hành lang và khu để xe. Các phòng đóng cửa sổ trong khoảng 30 phút.',
        pinned: false,
        createdAt: daysAgo(20),
      },
    ].map((a) => ({ ...a, buildingId: building.id, authorId: manager.id })),
  })

  // Phiếu hỗ trợ ở các trạng thái khác nhau
  const ticket = (code, data, comments = []) =>
    prisma.ticket.create({
      data: {
        buildingId: building.id,
        roomId: rooms[code].id,
        createdById: leaseOf(code).members[0].id,
        ...data,
        comments: {
          create: comments.map(([author, body, ago]) => ({ authorId: author.id, body, createdAt: daysAgo(ago, 15) })),
        },
      },
    })
  await ticket('P301', {
    title: 'Vòi nước nhà tắm bị rò rỉ',
    description: 'Vòi sen nhỏ giọt liên tục kể cả khi đã khóa chặt, sàn nhà tắm lúc nào cũng ướt.',
    category: 'WATER',
    priority: 'URGENT',
    createdAt: daysAgo(0, 8),
  })
  await ticket(
    'P102',
    {
      title: 'Điều hòa chạy nhưng không mát',
      description: 'Bật 20 độ cả tiếng vẫn nóng, cục nóng ngoài ban công kêu to.',
      category: 'EQUIPMENT',
      status: 'IN_PROGRESS',
      assigneeId: manager.id,
      appointmentAt: daysAgo(-1, 14),
      createdAt: daysAgo(3),
    },
    [[manager, 'Chị đã gọi thợ, chiều mai thợ qua kiểm tra và nạp gas nếu cần nhé.', 2]],
  )
  await ticket(
    'P201',
    {
      title: 'Wifi tầng 2 chập chờn buổi tối',
      description: 'Từ 20h đến 23h mạng rất chậm, hay mất kết nối.',
      category: 'INTERNET',
      status: 'DONE',
      assigneeId: manager.id,
      resolvedAt: daysAgo(12),
      rating: 5,
      ratingComment: 'Xử lý nhanh, mạng giờ ổn định rồi ạ.',
      createdAt: daysAgo(15),
    },
    [
      [manager, 'Bên mạng đã thay bộ phát mới cho tầng 2, em thử lại xem còn chậm không nhé.', 12],
      [me, 'Dạ ổn rồi ạ, em cảm ơn chị.', 12],
    ],
  )
  await ticket('P202', {
    title: 'Bóng đèn hành lang trước phòng bị cháy',
    description: 'Tối đi về hơi tối, nhờ chị thay giúp.',
    category: 'ELECTRICITY',
    status: 'DONE',
    assigneeId: manager.id,
    resolvedAt: daysAgo(25),
    createdAt: daysAgo(26),
  })

  // Chợ chung cư
  const expiresAt = addDays(new Date(), 14)
  await prisma.listing.createMany({
    data: [
      {
        sellerId: leaseOf('P101').members[0].id,
        category: 'HOUSEHOLD',
        title: 'Nồi cơm điện Sharp 1.8L',
        description: 'Dùng được 1 năm, nấu vẫn ngon, có xửng hấp.',
        price: 250_000,
        quantity: 1,
      },
      {
        sellerId: me.id,
        category: 'BOOKS',
        title: 'Sách IELTS Cambridge 15–18',
        description: 'Sách sạch, chưa viết vào. Lấy cả bộ giảm thêm.',
        price: 120_000,
        quantity: 4,
        condition: 'NEW',
      },
      {
        sellerId: leaseOf('P303').members[0].id,
        category: 'FURNITURE',
        title: 'Pass bàn học gỗ + ghế xoay',
        description: 'Cuối tháng mình chuyển đi nên pass lại, bạn nào cần qua phòng P303 xem nhé.',
        price: 400_000,
        quantity: 1,
        isMoveOutSale: true,
      },
      {
        sellerId: leaseOf('P202').members[0].id,
        category: 'OTHER',
        title: 'Tặng chậu cây lưỡi hổ',
        description: 'Nhà nhiều cây quá nên tặng lại, bạn nào thích thì nhắn mình.',
        price: 0,
        quantity: 2,
      },
    ].map((l, i) => ({
      condition: 'USED',
      ...l,
      buildingId: building.id,
      expiresAt,
      createdAt: daysAgo(i * 2 + 1),
    })),
  })

  // Nhóm chat của tòa và một cuộc chat 1-1 giữa người thuê demo và quản lý
  const residents = contracts.flatMap((c) => c.members)
  const group = await prisma.conversation.create({
    data: {
      buildingId: building.id,
      type: 'BUILDING',
      key: `B:${building.id}`,
      members: { create: [manager, ...residents].map((u) => ({ userId: u.id, joinedAt: daysAgo(90) })) },
    },
  })
  const groupMessages = [
    [
      manager,
      'Chào mọi người, đây là nhóm chung của tòa. Có việc gì cần báo cứ nhắn ở đây hoặc gửi phiếu hỗ trợ nhé.',
      30,
    ],
    [tenants[0], 'Dạ chào chị ạ.', 30],
    [tenants[7], 'Ai để quên áo mưa xanh ở khu để xe không ạ?', 6],
    [tenants[5], 'Của mình đó, cảm ơn bạn nha.', 6],
    [manager, 'Thứ Bảy này cắt nước buổi sáng, mọi người xem thông báo đã ghim nhé.', 2],
    [tenants[2], 'Chị ơi mấy giờ có nước lại ạ?', 1],
    [manager, 'Khoảng 11h em nhé.', 1],
  ]
  await createMessages(group.id, groupMessages)

  const direct = await prisma.conversation.create({
    data: {
      buildingId: building.id,
      type: 'DIRECT',
      key: `D:${building.id}:${Math.min(manager.id, me.id)}:${Math.max(manager.id, me.id)}`,
      createdById: me.id,
      members: { create: [me, manager].map((u) => ({ userId: u.id, joinedAt: daysAgo(20) })) },
    },
  })
  await createMessages(direct.id, [
    [me, 'Chị ơi tháng này em muốn đăng ký thêm một xe cho bạn cùng phòng được không ạ?', 4],
    [manager, 'Được em, bạn ấy tự khai biển số trong mục Xe của tôi rồi chị duyệt nhé.', 4],
  ])

  return { buildingId: building.id, invoices: invoices.length }
}

/** Tạo tin nhắn theo thứ tự thời gian; mọi người đã đọc trừ 2 tin cuối (để thấy số tin chưa đọc) */
async function createMessages(conversationId, rows) {
  const created = []
  for (const [i, [sender, body, ago]] of rows.entries()) {
    created.push(
      await prisma.message.create({
        data: { conversationId, senderId: sender.id, body, createdAt: daysAgo(ago, 10 + i) },
      }),
    )
  }
  const last = created.at(-1)
  await prisma.conversation.update({ where: { id: conversationId }, data: { lastMessageAt: last.createdAt } })
  const readUpTo = created.at(-3)?.id ?? null
  await prisma.conversationMember.updateMany({ where: { conversationId }, data: { lastReadMessageId: readUpTo } })
}
