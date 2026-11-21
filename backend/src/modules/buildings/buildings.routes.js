import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../../lib/prisma.js'
import { validate } from '../../lib/validate.js'
import { audit } from '../../lib/audit.js'
import { assertBuildingAccess, requireOnboarded, requireRole } from '../../middleware/auth.js'

const router = Router()
router.use(requireOnboarded)

const idParams = z.object({ id: z.coerce.number().int().positive() })
const buildingBody = z.object({
  name: z.string().trim().min(1, 'Nhập tên tòa'),
  address: z.string().trim().optional(),
  bankBin: z.string().trim().optional(),
  bankAccountNo: z.string().trim().optional(),
  bankAccountName: z.string().trim().optional(),
  invoiceDueDay: z.number().int().min(1).max(28).optional(),
  pickupFrom: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  pickupTo: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
  pickupCutoff: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .optional(),
})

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
  validate({ params: idParams, body: buildingBody.partial() }),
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
