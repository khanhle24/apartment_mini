import { audit } from '../../lib/audit.js'
import { badRequest, notFound } from '../../lib/errors.js'
import { paginate } from '../../lib/pagination.js'
import { prisma } from '../../lib/prisma.js'
import { ACCOUNT_SELECT, assertUnique, createAccount, setActive } from '../users/users.service.js'

const MANAGER_SELECT = {
  ...ACCOUNT_SELECT,
  managedBuildings: { select: { building: { select: { id: true, name: true } } } },
}

const shape = ({ managedBuildings, ...user }) => ({ ...user, buildings: managedBuildings.map((m) => m.building) })

async function assertBuildingsExist(db, buildingIds) {
  const count = await db.building.count({ where: { id: { in: buildingIds } } })
  if (count !== new Set(buildingIds).size) throw badRequest('Có tòa nhà không tồn tại')
}

export async function listManagers({ q, ...pagination }) {
  const where = {
    role: 'MANAGER',
    ...(q && { OR: [{ fullName: { contains: q, mode: 'insensitive' } }, { phone: { contains: q } }] }),
  }
  const page = await paginate(prisma.user, { where, select: MANAGER_SELECT, orderBy: { id: 'asc' } }, pagination)
  return { ...page, items: page.items.map(shape) }
}

export async function createManager(req, { buildingIds, ...data }) {
  return prisma.$transaction(async (tx) => {
    await assertBuildingsExist(tx, buildingIds)
    const { user, tempPassword } = await createAccount(tx, { ...data, role: 'MANAGER' })
    await tx.buildingManager.createMany({ data: buildingIds.map((buildingId) => ({ buildingId, userId: user.id })) })
    await audit(req, 'MANAGER_CREATED', { entity: 'User', entityId: user.id, meta: { buildingIds }, tx })
    const manager = await tx.user.findUniqueOrThrow({ where: { id: user.id }, select: MANAGER_SELECT })
    return { manager: shape(manager), tempPassword }
  })
}

export async function updateManager(req, id, { buildingIds, isActive, ...fields }) {
  const existing = await prisma.user.findUnique({ where: { id }, select: { id: true, role: true, isActive: true } })
  if (!existing || existing.role !== 'MANAGER') throw notFound('Không tìm thấy quản lý')

  return prisma.$transaction(async (tx) => {
    if (fields.phone !== undefined || fields.email !== undefined) await assertUnique(tx, fields, id)
    if (Object.keys(fields).length) {
      await tx.user.update({ where: { id }, data: fields })
      await audit(req, 'ACCOUNT_UPDATED', { entity: 'User', entityId: id, meta: { fields: Object.keys(fields) }, tx })
    }
    if (buildingIds) {
      await assertBuildingsExist(tx, buildingIds)
      await tx.buildingManager.deleteMany({ where: { userId: id } })
      await tx.buildingManager.createMany({ data: buildingIds.map((buildingId) => ({ buildingId, userId: id })) })
      await audit(req, 'MANAGER_BUILDINGS_CHANGED', { entity: 'User', entityId: id, meta: { buildingIds }, tx })
    }
    if (isActive !== undefined && isActive !== existing.isActive) await setActive(tx, req, id, isActive)
    return shape(await tx.user.findUniqueOrThrow({ where: { id }, select: MANAGER_SELECT }))
  })
}
