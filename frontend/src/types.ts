export type Role = 'ADMIN' | 'MANAGER' | 'TENANT'
export type ResidencyStatus = 'ACTIVE' | 'LEAVING' | 'LEFT'

export interface User {
  id: number
  phone: string
  fullName: string
  email: string | null
  role: Role
  avatarUrl: string | null
  mustChangePassword: boolean
  privacyAcceptedAt: string | null
}

export interface Residency {
  memberId: number
  contractId: number
  buildingId: number
  roomId: number
  roomCode?: string
  status: ResidencyStatus
  isRepresentative: boolean
  plannedLeaveOn: string | null
}

export interface Profile {
  user: User
  buildings: { id: number; name: string }[]
  residency: Residency | null
  readOnly: boolean
  /** Người thuê có ít nhất một xe đã duyệt (mới thấy Lịch lấy xe) */
  hasApprovedVehicle?: boolean
}

export const ROLE_LABEL: Record<Role, string> = {
  ADMIN: 'Admin hệ thống',
  MANAGER: 'Quản lý',
  TENANT: 'Người thuê',
}

export const RESIDENCY_LABEL: Record<ResidencyStatus, string> = {
  ACTIVE: 'Đang ở',
  LEAVING: 'Sắp chuyển đi',
  LEFT: 'Đã chuyển đi',
}

export interface Paged<T> {
  items: T[]
  page: number
  pageSize: number
  total: number
  totalPages: number
}

export interface Building {
  id: number
  name: string
  address: string | null
  bankBin: string | null
  bankAccountNo: string | null
  bankAccountName: string | null
  invoiceDueDay: number
  pickupFrom: string
  pickupTo: string
  pickupCutoff: string
  isActive: boolean
  _count?: { rooms: number }
}

export interface Account {
  id: number
  phone: string
  fullName: string
  email: string | null
  role: Role
  isActive: boolean
  mustChangePassword: boolean
  lastLoginAt: string | null
  createdAt: string
}

export interface Manager extends Account {
  buildings: { id: number; name: string }[]
}

export type RoomStatus = 'VACANT' | 'OCCUPIED' | 'MAINTENANCE'

export const ROOM_STATUS: Record<RoomStatus, { label: string; color: string }> = {
  VACANT: { label: 'Trống', color: 'green' },
  OCCUPIED: { label: 'Đang thuê', color: 'blue' },
  MAINTENANCE: { label: 'Đang sửa chữa', color: 'orange' },
}

export interface Room {
  id: number
  buildingId: number
  code: string
  floor: number | null
  area: number | null
  defaultRent: number | null
  maxPeople: number | null
  status: RoomStatus
  note: string | null
  activeContract: {
    id: number
    rent: number
    startDate: string
    representative: { id: number; fullName: string }
    people: number
  } | null
}

export interface RoomList extends Paged<Room> {
  summary: Record<RoomStatus | 'total', number>
}

export type DepositStatus = 'HOLDING' | 'REFUNDED' | 'PARTIAL_REFUNDED' | 'FORFEITED'

export const DEPOSIT_STATUS: Record<DepositStatus, { label: string; color: string }> = {
  HOLDING: { label: 'Đang giữ', color: 'blue' },
  REFUNDED: { label: 'Đã hoàn', color: 'green' },
  PARTIAL_REFUNDED: { label: 'Hoàn một phần', color: 'orange' },
  FORFEITED: { label: 'Mất cọc', color: 'red' },
}

export const RESIDENCY_COLOR: Record<ResidencyStatus, string> = {
  ACTIVE: 'green',
  LEAVING: 'orange',
  LEFT: 'default',
}

export interface Deposit {
  id: number
  amount: number
  receivedOn: string
  status: DepositStatus
  refundedAmount: number | null
  settledAt: string | null
  note: string | null
  deductions: { id: number; reason: string; amount: number }[]
}

export interface ContractMember {
  id: number
  joinedOn: string
  plannedLeaveOn: string | null
  leftOn: string | null
  status: ResidencyStatus
  user: {
    id: number
    fullName: string
    phone: string
    email: string | null
    isActive: boolean
    lastLoginAt: string | null
  }
}

export interface Contract {
  id: number
  buildingId: number
  roomId: number
  rent: number
  startDate: string
  endDate: string | null
  noticeDays: number
  status: 'ACTIVE' | 'ENDED'
  endedAt: string | null
  note: string | null
  room: { id: number; code: string; floor: number | null }
  representative: { id: number; fullName: string; phone: string }
  members: ContractMember[]
  deposit: Deposit | null
}

export interface Residence {
  membership: {
    id: number
    status: ResidencyStatus
    joinedOn: string
    plannedLeaveOn: string | null
    leftOn: string | null
  }
  contract: {
    id: number
    status: 'ACTIVE' | 'ENDED'
    room: { code: string; floor: number | null }
    building: { name: string; address: string | null }
    rent: number
    startDate: string
    endDate: string | null
    noticeDays: number
    representative: { id: number; fullName: string }
    roommates: { id: number; fullName: string; status: ResidencyStatus }[]
    deposit: Deposit | null
  }
  isRepresentative: boolean
}

export type VehicleStatus = 'PENDING' | 'APPROVED' | 'REJECTED' | 'INACTIVE'

export const VEHICLE_STATUS: Record<VehicleStatus, { label: string; color: string }> = {
  PENDING: { label: 'Chờ duyệt', color: 'orange' },
  APPROVED: { label: 'Đã duyệt', color: 'green' },
  REJECTED: { label: 'Bị từ chối', color: 'red' },
  INACTIVE: { label: 'Đã hủy', color: 'default' },
}

export interface Vehicle {
  id: number
  plate: string
  description: string | null
  status: VehicleStatus
  createdAt: string
  approvedAt: string | null
  owner: { id: number; fullName: string }
  roomCode: string
}

export interface VehicleList extends Paged<Vehicle> {
  summary: Record<VehicleStatus, number>
}

// ───────────── Hóa đơn & thanh toán ─────────────

export type InvoiceStatus = 'DRAFT' | 'UNPAID' | 'PARTIAL' | 'PAID' | 'OVERDUE' | 'CANCELLED'
export type PaymentStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED'

export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; color: string }> = {
  DRAFT: { label: 'Nháp', color: 'default' },
  UNPAID: { label: 'Chưa thanh toán', color: 'blue' },
  PARTIAL: { label: 'Thanh toán một phần', color: 'orange' },
  PAID: { label: 'Đã thanh toán', color: 'green' },
  OVERDUE: { label: 'Quá hạn', color: 'red' },
  CANCELLED: { label: 'Đã hủy', color: 'default' },
}

export const PAYMENT_STATUS: Record<PaymentStatus, { label: string; color: string }> = {
  PENDING: { label: 'Chờ xác nhận', color: 'orange' },
  CONFIRMED: { label: 'Đã xác nhận', color: 'green' },
  REJECTED: { label: 'Bị từ chối', color: 'red' },
}

export const PAYMENT_METHOD: Record<string, string> = { BANK_TRANSFER: 'Chuyển khoản', CASH: 'Tiền mặt' }

export interface InvoiceRow {
  id: number
  code: string
  period: string
  status: InvoiceStatus
  total: number
  paidAmount: number
  dueDate: string
  issuedAt: string | null
  room: { code: string }
  recipient: { id: number; fullName: string }
  pendingPayments: number
}

export interface InvoiceList extends Paged<InvoiceRow> {
  summary: { issuedTotal?: number; collected?: number; owed?: number }
}

export interface InvoiceItem {
  id: number
  code: string
  label: string
  quantity: number
  unitPrice: number
  amount: number
  detail: string | null
}

export interface PaymentRecord {
  id: number
  amount: number
  method: string
  status: PaymentStatus
  note: string | null
  createdAt: string
  confirmedAt: string | null
  submittedBy: { id: number; fullName: string } | null
  confirmedBy: { id: number; fullName: string } | null
}

export interface InvoiceDetail extends Omit<InvoiceRow, 'pendingPayments'> {
  contractId: number
  peopleCount: number
  parkingCount: number
  remaining: number
  cancelReason: string | null
  items: InvoiceItem[]
  payments: PaymentRecord[]
  building: { name: string }
  transfer: {
    qrUrl: string | null
    bankAccountNo: string | null
    bankAccountName: string | null
    content: string
  } | null
}

export interface PendingPayment {
  id: number
  invoiceId: number
  amount: number
  note: string | null
  createdAt: string
  submittedBy: { id: number; fullName: string } | null
  invoice: { code: string; period: string; total: number; paidAmount: number; room: { code: string } }
}

export interface ReadingValues {
  id: number
  electricOld: number
  electricNew: number
  waterOld: number
  waterNew: number
  electricUsed: number
  waterUsed: number
  meterReplaced: boolean
  note: string | null
}

export interface BoardRow {
  contractId: number
  contractStatus: 'ACTIVE' | 'ENDED'
  room: { id: number; code: string }
  representative: { id: number; fullName: string }
  rent: number
  people: number
  previous: { electric: number; water: number; period: string } | null
  reading: ReadingValues | null
  invoice: { id: number; code: string; status: InvoiceStatus; total: number } | null
  editable: boolean
  state: 'NO_READING' | 'READY' | 'DRAFT' | 'ISSUED'
}

export interface Board {
  pricesError: string | null
  rows: BoardRow[]
  summary: { total: number; noReading: number; ready: number; draft: number; issued: number }
}

export type PriceCode = 'ELECTRICITY' | 'WATER' | 'HYGIENE' | 'PARKING' | 'LAUNDRY' | 'INTERNET' | 'ELEVATOR'

export const PRICE_FIELDS: { code: PriceCode; label: string; unit: string }[] = [
  { code: 'ELECTRICITY', label: 'Điện', unit: 'đ / số' },
  { code: 'WATER', label: 'Nước', unit: 'đ / khối' },
  { code: 'HYGIENE', label: 'Vệ sinh', unit: 'đ / người' },
  { code: 'PARKING', label: 'Gửi xe', unit: 'đ / người có xe' },
  { code: 'LAUNDRY', label: 'Máy giặt sấy', unit: 'đ / người' },
  { code: 'INTERNET', label: 'Internet', unit: 'đ / phòng' },
  { code: 'ELEVATOR', label: 'Thang máy', unit: 'đ / người' },
]

export interface PriceTable {
  currentPeriod: string
  current: Partial<Record<PriceCode, number>>
  upcoming: { validFrom: string; prices: Partial<Record<PriceCode, number>> }[]
  minEffectiveFrom: string | null
}

// ───────────── Thông báo ─────────────

export interface AppNotification {
  id: number
  type: string
  title: string
  body: string | null
  link: string | null
  readAt: string | null
  createdAt: string
}

export interface Announcement {
  id: number
  buildingId: number
  title: string
  body: string
  pinned: boolean
  createdAt: string
  updatedAt: string
  author: { id: number; fullName: string }
  image: MediaItem | null
}

// ───────────── Tệp đính kèm, phiếu hỗ trợ, lịch lấy xe ─────────────

export interface MediaItem {
  id: number
  kind: 'IMAGE' | 'VIDEO'
  mime: string
  size: number
  /** Đường dẫn có chữ ký, hết hạn sau ~10 phút: lấy lại bằng cách tải lại chi tiết */
  url: string
}

export type TicketStatus = 'NEW' | 'IN_PROGRESS' | 'DONE' | 'REJECTED'
export type TicketCategory = 'ELECTRICITY' | 'WATER' | 'EQUIPMENT' | 'INTERNET' | 'OTHER'
export type TicketPriority = 'NORMAL' | 'URGENT'

export const TICKET_STATUS: Record<TicketStatus, { label: string; color: string }> = {
  NEW: { label: 'Mới', color: 'blue' },
  IN_PROGRESS: { label: 'Đang xử lý', color: 'orange' },
  DONE: { label: 'Hoàn thành', color: 'green' },
  REJECTED: { label: 'Từ chối', color: 'red' },
}

export const TICKET_CATEGORY: Record<TicketCategory, string> = {
  ELECTRICITY: 'Điện',
  WATER: 'Nước',
  EQUIPMENT: 'Thiết bị',
  INTERNET: 'Internet',
  OTHER: 'Khác',
}

export interface TicketRow {
  id: number
  buildingId: number
  title: string
  category: TicketCategory
  priority: TicketPriority
  status: TicketStatus
  rating: number | null
  appointmentAt: string | null
  createdAt: string
  updatedAt: string
  room: { code: string }
  createdBy: { id: number; fullName: string }
  assignee: { id: number; fullName: string } | null
  commentCount: number
  mediaCount: number
}

export interface TicketComment {
  id: number
  body: string
  createdAt: string
  author: { id: number; fullName: string; role: Role }
}

export interface TicketDetail extends TicketRow {
  description: string
  rejectReason: string | null
  resolvedAt: string | null
  ratingComment: string | null
  media: MediaItem[]
  comments: TicketComment[]
}

export interface TicketList extends Paged<TicketRow> {
  summary: Record<TicketStatus, number>
}

export interface PickupVehicle {
  id: number
  plate: string
  description: string | null
  /** Giờ đã đăng ký cho ngày mai */
  time: string | null
  /** Giờ đã đăng ký cho hôm nay (chỉ xem) */
  todayTime: string | null
}

export interface MyPickups {
  date: string
  today: string
  locked: boolean
  cutoff: string
  pickupFrom: string
  pickupTo: string
  slots: string[]
  vehicles: PickupVehicle[]
}

export interface PickupEntry {
  id: number
  plate: string
  description: string | null
  room: string
  owner: { id: number; fullName: string }
}

export interface PickupDay {
  date: string
  locked: boolean
  building: { id: number; pickupFrom: string; pickupTo: string; pickupCutoff: string }
  registrations: (PickupEntry & { time: string })[]
  unregistered: PickupEntry[]
  totals: { registered: number; approvedVehicles: number }
}

// ───────────── Chat ─────────────
export interface ChatConversation {
  id: number
  type: 'BUILDING' | 'DIRECT'
  title: string
  subtitle: string | null
  unread: number
  last: { senderId: number; body: string | null; createdAt: string } | null
  /** Chỉ có ở chat 1-1 */
  otherUserId?: number | null
  otherRole?: Role | null
  /** Mình đã chặn người kia: không nhắn riêng được cho tới khi bỏ chặn */
  blockedByMe?: boolean
}

export interface ChatMessage {
  id: number
  conversationId: number
  senderId: number
  senderName: string
  senderRole: Role
  senderRoom: string | null
  /** null khi tin bị quản lý ẩn (người thuê không thấy nội dung) */
  body: string | null
  hidden: boolean
  /** Tài khoản người gửi đã ẩn danh nên nội dung bị xóa */
  removed: boolean
  /** Thẻ bài đăng chợ đính kèm */
  listing: { id: number; title: string; price: number; status: ListingStatus; cover: MediaItem | null } | null
  createdAt: string
}

export interface ChatPerson {
  id: number
  fullName: string
  role: Role
  roomCode: string | null
}

// ───────────── Chợ chung cư ─────────────

export type ListingCategory = 'ELECTRONICS' | 'BOOKS' | 'HOUSEHOLD' | 'CLOTHES' | 'FURNITURE' | 'OTHER'
export type ListingStatus = 'ACTIVE' | 'SOLD_OUT' | 'EXPIRED' | 'WITHDRAWN' | 'REMOVED'
export type ReservationStatus = 'PENDING' | 'CONFIRMED' | 'REJECTED' | 'COMPLETED' | 'CANCELLED' | 'EXPIRED'

export const LISTING_CATEGORY: Record<ListingCategory, string> = {
  ELECTRONICS: 'Đồ công nghệ',
  BOOKS: 'Sách',
  HOUSEHOLD: 'Đồ gia dụng',
  CLOTHES: 'Quần áo',
  FURNITURE: 'Nội thất',
  OTHER: 'Khác',
}

export const LISTING_STATUS: Record<ListingStatus, { label: string; color: string }> = {
  ACTIVE: { label: 'Đang bán', color: 'green' },
  SOLD_OUT: { label: 'Hết hàng', color: 'default' },
  EXPIRED: { label: 'Hết hạn', color: 'default' },
  WITHDRAWN: { label: 'Đã gỡ', color: 'default' },
  REMOVED: { label: 'Bị gỡ', color: 'red' },
}

export const RESERVATION_STATUS: Record<ReservationStatus, { label: string; color: string }> = {
  PENDING: { label: 'Chờ xác nhận', color: 'orange' },
  CONFIRMED: { label: 'Đã xác nhận', color: 'blue' },
  REJECTED: { label: 'Bị từ chối', color: 'red' },
  COMPLETED: { label: 'Đã giao', color: 'green' },
  CANCELLED: { label: 'Đã hủy', color: 'default' },
  EXPIRED: { label: 'Quá hạn', color: 'default' },
}

export interface ListingRow {
  id: number
  buildingId: number
  title: string
  category: ListingCategory
  condition: 'NEW' | 'USED'
  /** 0 = Miễn phí */
  price: number
  quantity: number
  /** Số còn có thể đặt giữ (đã trừ phần đang được giữ) */
  available: number
  isMoveOutSale: boolean
  expiresAt: string
  status: ListingStatus
  createdAt: string
  seller: { id: number; fullName: string; roomCode: string | null }
  cover: MediaItem | null
  imageCount: number
  mine: boolean
  /** Chỉ ở "Bài của tôi" */
  pendingCount?: number
}

export interface ListingReservation {
  id: number
  quantity: number
  status: ReservationStatus
  expiresAt: string
  createdAt: string
}

export interface ListingDetail extends ListingRow {
  description: string
  images: MediaItem[]
  removedReason: string | null
  /** Số báo cáo đang chờ (chỉ quản lý) */
  openReports?: number
  myReservation: ListingReservation | null
  /** Người bán và quản lý thấy ai đang đặt giữ */
  reservations: (ListingReservation & { buyer: { id: number; fullName: string; roomCode: string | null } })[]
}

export interface MyReservationRow extends ListingReservation {
  listing: {
    id: number
    title: string
    price: number
    status: ListingStatus
    seller: { id: number; fullName: string }
    cover: MediaItem | null
  }
}

export interface ListingReportRow {
  id: number
  reason: string
  status: 'OPEN' | 'RESOLVED' | 'DISMISSED'
  createdAt: string
  handledAt: string | null
  reporter: { id: number; fullName: string }
  listing: { id: number; title: string; status: ListingStatus; seller: { id: number; fullName: string } }
}

// ── Bảng điều khiển & ngân hàng (giai đoạn 7) ──
export interface DashboardData {
  period: string
  rooms: { total: number; occupied: number; vacant: number; maintenance: number }
  month: {
    draftCount: number
    invoiceCount: number
    invoiced: number
    collected: number
    outstanding: number
    paidCount: number
    partialCount: number
    unpaidCount: number
    overdueCount: number
  }
  trend: { period: string; invoiced: number; collected: number }[]
  overdue: {
    count: number
    amount: number
    top: {
      invoiceId: number
      code: string
      roomCode: string
      recipientName: string
      period: string
      remaining: number
      daysOverdue: number
    }[]
  }
  todo: {
    pendingPayments: number
    pendingVehicles: number
    openTickets: number
    unmatchedBank: number
    leavingResidents: number
  }
}

export type BankTxnStatus = 'MATCHED' | 'UNMATCHED' | 'DISMISSED'

export const BANK_TXN_STATUS: Record<BankTxnStatus, { label: string; color: string }> = {
  MATCHED: { label: 'Đã khớp', color: 'green' },
  UNMATCHED: { label: 'Chưa khớp', color: 'orange' },
  DISMISSED: { label: 'Đã bỏ qua', color: 'default' },
}

export interface BankTransactionRow {
  id: number
  amount: number
  content: string
  occurredAt: string
  status: BankTxnStatus
  reason: string | null
  wrongAccount: boolean
  handledAt: string | null
  createdAt: string
  invoice: { id: number; code: string; room: { code: string } } | null
}

export interface BankWebhookInfo {
  configured: boolean
  createdAt: string | null
  lastUsedAt: string | null
}
