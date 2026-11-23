// Đọc / tạo file Excel cho chức năng nhập hàng loạt. Hàm thuần, không đụng DB.
import ExcelJS from 'exceljs'

export const SHEETS = { rooms: 'Phong', tenants: 'NguoiThue', guide: 'HuongDan' }

export const ROOM_COLUMNS = [
  { key: 'code', header: 'Mã phòng *', width: 14 },
  { key: 'floor', header: 'Tầng', width: 8 },
  { key: 'area', header: 'Diện tích (m2)', width: 14 },
  { key: 'defaultRent', header: 'Giá niêm yết (đ)', width: 16 },
  { key: 'maxPeople', header: 'Số người tối đa', width: 15 },
  { key: 'note', header: 'Ghi chú', width: 30 },
]

export const TENANT_COLUMNS = [
  { key: 'roomCode', header: 'Mã phòng *', width: 12 },
  { key: 'fullName', header: 'Họ tên *', width: 24 },
  { key: 'phone', header: 'Số điện thoại *', width: 16 },
  { key: 'email', header: 'Email', width: 24 },
  { key: 'isRepresentative', header: 'Đại diện (ghi x)', width: 15 },
  { key: 'rent', header: 'Giá thuê/tháng (đ)', width: 18 },
  { key: 'startDate', header: 'Ngày bắt đầu (DD/MM/YYYY)', width: 24 },
  { key: 'deposit', header: 'Tiền cọc (đ)', width: 14 },
  { key: 'depositDate', header: 'Ngày nhận cọc (DD/MM/YYYY)', width: 24 },
  { key: 'noticeDays', header: 'Báo trước (ngày)', width: 15 },
]

/** File mẫu: 2 trang nhập liệu + 1 trang hướng dẫn có ví dụ. */
export async function buildTemplate() {
  const wb = new ExcelJS.Workbook()
  wb.creator = 'Chung Cư Mini'

  const guide = wb.addWorksheet(SHEETS.guide)
  guide.columns = [{ width: 110 }]
  const lines = [
    'HƯỚNG DẪN NHẬP PHÒNG VÀ NGƯỜI THUÊ',
    '',
    'Trang "Phong": mỗi dòng một phòng. Phòng đã có trong hệ thống sẽ được bỏ qua (không ghi đè).',
    'Trang "NguoiThue": mỗi dòng một người đang ở. Những người cùng "Mã phòng" thuộc cùng một hợp đồng.',
    'Mỗi phòng phải có đúng một người ghi "x" ở cột "Đại diện". Giá thuê, ngày bắt đầu, tiền cọc ghi ở dòng của người đại diện.',
    'Số điện thoại dùng để đăng nhập, không được trùng. Ngày ghi dạng 15/01/2026. Tiền ghi số, ví dụ 3500000.',
    'Phòng có người thuê phải đang Trống (hoặc là phòng mới trong trang "Phong").',
    'Hệ thống kiểm tra toàn bộ file và báo lỗi từng dòng TRƯỚC khi lưu. Chỉ lưu khi không còn lỗi nào.',
    '',
    'VÍ DỤ trang NguoiThue:',
    'P301 | Nguyễn Văn A | 0912345678 | a@gmail.com | x | 3500000 | 01/01/2026 | 3500000 | 01/01/2026 | 30',
    'P301 | Trần Thị B   | 0987654321 |             |   |         |            |         |            |',
  ]
  lines.forEach((text, i) => {
    guide.getCell(i + 1, 1).value = text
    if (i === 0) guide.getCell(i + 1, 1).font = { bold: true, size: 14 }
  })

  for (const [name, columns] of [
    [SHEETS.rooms, ROOM_COLUMNS],
    [SHEETS.tenants, TENANT_COLUMNS],
  ]) {
    const ws = wb.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] })
    ws.columns = columns.map(({ key, header, width }) => ({ key, header, width }))
    const header = ws.getRow(1)
    header.font = { bold: true, color: { argb: 'FFFFFFFF' } }
    header.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF0EA5E9' } }
  }
  return Buffer.from(await wb.xlsx.writeBuffer())
}

/** Giá trị ô Excel → chuỗi đã trim (xử lý rich text, hyperlink, công thức). */
export function cellText(value) {
  if (value == null) return ''
  if (value instanceof Date) return value.toISOString()
  if (typeof value === 'object') {
    if (Array.isArray(value.richText))
      return value.richText
        .map((r) => r.text)
        .join('')
        .trim()
    if ('result' in value) return cellText(value.result)
    if ('text' in value) return cellText(value.text)
    return ''
  }
  return String(value).trim()
}

/** Ngày trong ô Excel → Date 00:00 UTC (hoặc null nếu trống, undefined nếu sai). */
export function cellDate(value) {
  if (value == null || value === '') return null
  if (typeof value === 'object' && !(value instanceof Date) && 'result' in value) return cellDate(value.result)
  if (value instanceof Date) return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()))
  if (typeof value === 'number') {
    // Số seri ngày của Excel (ô chưa định dạng ngày)
    const d = new Date(Math.round((value - 25569) * 86_400_000))
    return Number.isNaN(d.getTime())
      ? undefined
      : new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()))
  }
  const text = cellText(value)
  let m = text.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4})$/)
  if (m) return validDate(+m[3], +m[2], +m[1])
  m = text.match(/^(\d{4})-(\d{2})-(\d{2})/)
  if (m) return validDate(+m[1], +m[2], +m[3])
  return undefined
}

function validDate(y, mo, d) {
  const date = new Date(Date.UTC(y, mo - 1, d))
  return date.getUTCFullYear() === y && date.getUTCMonth() === mo - 1 && date.getUTCDate() === d ? date : undefined
}

/**
 * Số nguyên (tiền, tầng, số người): chấp nhận 3500000, "3500000", "3.500.000", "3,500,000đ".
 * Dấu chấm/phẩy chỉ được hiểu là phân cách hàng nghìn khi đúng nhóm 3 chữ số —
 * "20.5" là số lẻ nên báo sai (NaN) thay vì lặng lẽ đọc thành 205. null nếu trống.
 */
export function cellInt(value) {
  if (typeof value === 'object' && value && 'result' in value) return cellInt(value.result)
  if (typeof value === 'number') return Number.isInteger(value) ? value : Number.NaN
  const text = cellText(value).replace(/\s/g, '').replace(/đ$/i, '')
  if (!text) return null
  if (/^\d+$/.test(text)) return Number(text)
  if (/^\d{1,3}([.,]\d{3})+$/.test(text)) return Number(text.replace(/[.,]/g, ''))
  return Number.NaN
}

/** Số thập phân (diện tích): 20.5 hoặc "20,5" / "20.5" (tối đa 2 chữ số lẻ). null nếu trống, NaN nếu sai. */
export function cellDecimal(value) {
  if (typeof value === 'object' && value && 'result' in value) return cellDecimal(value.result)
  if (typeof value === 'number') return Number.isFinite(value) ? value : Number.NaN
  const text = cellText(value).replace(/\s/g, '')
  if (!text) return null
  return /^\d+([.,]\d{1,2})?$/.test(text) ? Number(text.replace(',', '.')) : Number.NaN
}

const MAX_ROWS = 1000

/** Đọc file → { rooms: [{row, ...cells}], tenants: [...] } theo tên cột. Bỏ dòng trống. */
export async function readWorkbook(buffer) {
  const wb = new ExcelJS.Workbook()
  await wb.xlsx.load(buffer)
  const read = (name, columns) => {
    const ws = wb.getWorksheet(name)
    if (!ws) return []
    if (ws.rowCount > MAX_ROWS + 1) throw new Error(`Trang "${name}" có quá ${MAX_ROWS} dòng`)
    const rows = []
    ws.eachRow({ includeEmpty: false }, (row, rowNumber) => {
      if (rowNumber === 1) return
      const record = { row: rowNumber }
      columns.forEach((col, i) => {
        record[col.key] = row.getCell(i + 1).value
      })
      if (columns.some((col) => cellText(record[col.key]) !== '')) rows.push(record)
    })
    return rows
  }
  if (!wb.getWorksheet(SHEETS.rooms) && !wb.getWorksheet(SHEETS.tenants)) {
    throw new Error('File không đúng mẫu: thiếu trang "Phong" và "NguoiThue". Hãy tải file mẫu.')
  }
  return { rooms: read(SHEETS.rooms, ROOM_COLUMNS), tenants: read(SHEETS.tenants, TENANT_COLUMNS) }
}
