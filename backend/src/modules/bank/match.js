// Khớp nội dung chuyển khoản với mã hóa đơn. Hàm thuần, có test (tests/bank.test.js).

/** Bỏ mọi ký tự không phải chữ/số và đổi sang chữ hoa: ngân hàng hay chèn khoảng trắng, dấu gạch. */
export const normalizeText = (text) =>
  String(text ?? '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')

/** Nội dung có khả năng chứa mã hóa đơn (HDyymm...) hay không — để khỏi truy vấn DB vô ích. */
export const mayContainInvoiceCode = (content) => /HD\d{4}/.test(normalizeText(content))

/**
 * Tìm hóa đơn mà nội dung chuyển khoản nhắc tới.
 *  - Lấy mã DÀI NHẤT khớp (HD2611P301 thắng HD2611P30).
 *  - Mã kết thúc bằng chữ số mà ngay sau đó là chữ số nữa thì không tính (P30 không khớp "P301").
 *  - Hai hóa đơn khác nhau cùng độ dài tốt nhất → mơ hồ, không tự khớp.
 * @param {string} content
 * @param {{ id: number, code: string }[]} invoices
 * @returns {{ invoice: object } | { ambiguous: true } | null}
 */
export function matchInvoice(content, invoices) {
  const text = normalizeText(content)
  const hits = []
  for (const invoice of invoices) {
    const code = normalizeText(invoice.code)
    if (!code) continue
    let from = 0
    for (;;) {
      const at = text.indexOf(code, from)
      if (at === -1) break
      const next = text[at + code.length]
      const runsOn = next !== undefined && /\d/.test(code.at(-1)) && /\d/.test(next)
      if (!runsOn) {
        hits.push({ invoice, length: code.length })
        break
      }
      from = at + 1
    }
  }
  if (!hits.length) return null
  const best = Math.max(...hits.map((h) => h.length))
  const top = hits.filter((h) => h.length === best)
  const ids = new Set(top.map((h) => h.invoice.id))
  return ids.size === 1 ? { invoice: top[0].invoice } : { ambiguous: true }
}
