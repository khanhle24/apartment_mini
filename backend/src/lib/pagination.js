import { z } from 'zod'

/**
 * Quy ước phân trang cho mọi API danh sách:
 *   GET /api/xxx?page=1&pageSize=20  →  { items, page, pageSize, total, totalPages }
 * pageSize tối đa 100 để không ai tải cả bảng một lần.
 */
export const paginationQuery = z.object({
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})

/** Tham số skip/take cho Prisma. */
export const toPrisma = ({ page, pageSize }) => ({ skip: (page - 1) * pageSize, take: pageSize })

export function pageResult(items, total, { page, pageSize }) {
  return { items, page, pageSize, total, totalPages: Math.max(1, Math.ceil(total / pageSize)) }
}

/** Chạy song song truy vấn dữ liệu và đếm tổng. `findArgs` là tham số findMany (không gồm skip/take). */
export async function paginate(model, findArgs, pagination) {
  const [items, total] = await Promise.all([
    model.findMany({ ...findArgs, ...toPrisma(pagination) }),
    model.count({ where: findArgs.where }),
  ])
  return pageResult(items, total, pagination)
}
