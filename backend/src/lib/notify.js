/**
 * Tạo thông báo trong app cho một hoặc nhiều người. Truyền `tx` để ghi cùng transaction với thao tác gốc.
 * Nội dung thông báo KHÔNG chứa số tiền hay chi tiết riêng tư (xem docs/SPEC.md mục 9).
 */
export async function notify(db, userIds, { type, title, body, link }) {
  const ids = [...new Set(userIds.filter(Boolean))]
  if (!ids.length) return
  await db.notification.createMany({
    data: ids.map((userId) => ({ userId, type, title, body: body ?? null, link: link ?? null })),
  })
}
