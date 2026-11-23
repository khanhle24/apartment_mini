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

export interface RoomList {
  items: Room[]
  summary: Record<RoomStatus | 'total', number>
}
