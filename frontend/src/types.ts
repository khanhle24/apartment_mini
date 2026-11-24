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
  PARTIAL: { label: 'Trả một phần', color: 'orange' },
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
}
