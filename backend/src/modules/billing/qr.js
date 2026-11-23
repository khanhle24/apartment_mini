/**
 * Đường dẫn ảnh QR VietQR (dịch vụ công khai img.vietqr.io, không cần khóa). Hàm thuần.
 * QR chỉ chứa số tài khoản của tòa (vốn để người thuê chuyển tiền), số tiền còn nợ và mã hóa đơn.
 * Trả về null nếu tòa chưa cấu hình tài khoản hoặc số tiền không hợp lệ.
 */
export function vietQrUrl({ bin, accountNo, accountName, amount, content }) {
  if (!/^\d{6}$/.test(bin ?? '') || !/^\d{6,20}$/.test(accountNo ?? '')) return null
  if (!Number.isInteger(amount) || amount <= 0) return null
  const params = [`amount=${amount}`, `addInfo=${encodeURIComponent(content)}`]
  if (accountName) params.push(`accountName=${encodeURIComponent(accountName)}`)
  return `https://img.vietqr.io/image/${bin}-${accountNo}-compact2.png?${params.join('&')}`
}
