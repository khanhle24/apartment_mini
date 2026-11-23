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
