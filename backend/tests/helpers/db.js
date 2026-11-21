import { prisma } from '../../src/lib/prisma.js'

/** Xóa sạch dữ liệu mọi bảng (giữ cấu trúc). Gọi trong beforeEach để các test độc lập với nhau. */
export async function resetDb() {
  if (!/_test(\?|$)/.test(process.env.DATABASE_URL ?? '')) throw new Error('resetDb chỉ chạy trên DB test')
  const tables = await prisma.$queryRaw`
    SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`
  const list = tables.map((t) => `"${t.tablename}"`).join(', ')
  await prisma.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`)
}

export { prisma }
