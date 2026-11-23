import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { validate } from '../../lib/validate.js'
import { audit } from '../../lib/audit.js'
import { assertBuildingAccess, requireOnboarded, requireRole } from '../../middleware/auth.js'

const router = Router()
router.use(requireOnboarded)

const idParams = z.object({ id: z.coerce.number().int().positive() })
/** Chuỗi tùy chọn: '' hoặc null => null (xóa giá trị). `pattern` kiểm tra khi có giá trị. */
const optionalText = (max, pattern, message) =>
  z
    .union([z.literal(''), z.null(), pattern ? z.string().trim().regex(pattern, message) : z.string().trim().max(max)])
    .optional()
    .transform((v) => (v === '' ? null : v))
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Giờ phải có dạng HH:mm')

const buildingFields = z.object({
  name: z.string().trim().min(1, 'Nhập tên tòa').max(100),
  address: optionalText(200),
  bankBin: optionalText(6, /^\d{6}$/, 'Mã BIN gồm 6 chữ số'),
  bankAccountNo: optionalText(20, /^\d{6,20}$/, 'Số tài khoản chỉ gồm 6–20 chữ số'),
  bankAccountName: optionalText(100),
  invoiceDueDay: z.number().int().min(1).max(28).optional(),
  pickupFrom: hhmm.optional(),
  pickupTo: hhmm.optional(),
  pickupCutoff: hhmm.optional(),
})
const pickupOrder = [
  (b) => !(b.pickupFrom && b.pickupTo) || b.pickupFrom < b.pickupTo,
  { message: 'Giờ bắt đầu lấy xe phải trước giờ kết thúc', path: ['pickupTo'] },
]
const buildingBody = buildingFields.refine(...pickupOrder)
const buildingPatch = buildingFields.partial().refine(...pickupOrder)

// Danh sách tòa trong phạm vi người dùng
router.get('/', async (req, res) => {
  const { buildingIds } = req.access
  const buildings = await prisma.building.findMany({
    where: buildingIds === 'ALL' ? {} : { id: { in: buildingIds } },
    include: { _count: { select: { rooms: true } } },
    orderBy: { id: 'asc' },
  })
  res.json(buildings)
})

router.get('/:id', validate({ params: idParams }), async (req, res) => {
  const { id } = req.valid.params
  assertBuildingAccess(req.access, id)
  res.json(await prisma.building.findUniqueOrThrow({ where: { id } }))
})

// Admin tạo tòa mới
router.post('/', requireRole('ADMIN'), validate({ body: buildingBody }), async (req, res) => {
  const building = await prisma.building.create({ data: req.valid.body })
  await audit(req, 'BUILDING_CREATED', { entity: 'Building', entityId: building.id, buildingId: building.id })
  res.status(201).json(building)
})

// Admin hoặc quản lý của tòa cập nhật cài đặt
router.patch(
  '/:id',
  requireRole('ADMIN', 'MANAGER'),
  validate({ params: idParams, body: buildingPatch }),
  async (req, res) => {
    const { id } = req.valid.params
    assertBuildingAccess(req.access, id)
    const building = await prisma.building.update({ where: { id }, data: req.valid.body })
    await audit(req, 'BUILDING_UPDATED', {
      entity: 'Building',
      entityId: id,
      buildingId: id,
      meta: { fields: Object.keys(req.valid.body) },
    })
    res.json(building)
  },
)

export default router
