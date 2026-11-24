import type { ReactNode } from 'react'
import {
  ApartmentOutlined,
  AppstoreOutlined,
  BankOutlined,
  CarFilled,
  CarOutlined,
  DollarOutlined,
  FileTextFilled,
  FileTextOutlined,
  HomeFilled,
  HomeOutlined,
  MessageFilled,
  MessageOutlined,
  NotificationOutlined,
  ScheduleOutlined,
  SettingOutlined,
  ShopFilled,
  ShopOutlined,
  TeamOutlined,
  ToolOutlined,
  UserSwitchOutlined,
} from '@ant-design/icons'
import type { Profile } from './types'

export interface NavItem {
  path: string
  label: string
  icon: ReactNode
  /** Mô tả ngắn hiển thị ở trang "Sắp có" */
  description: string
}

const tenantMenu: NavItem[] = [
  { path: '/', label: 'Trang chủ', icon: <HomeOutlined />, description: 'Tổng quan phòng của bạn' },
  {
    path: '/my-room',
    label: 'Phòng của tôi',
    icon: <ApartmentOutlined />,
    description: 'Thông tin thuê, người ở cùng, báo chuyển đi và tiền cọc.',
  },
  {
    path: '/invoices',
    label: 'Hóa đơn',
    icon: <FileTextOutlined />,
    description: 'Xem hóa đơn hằng tháng, quét QR để thanh toán và xem lịch sử đã trả.',
  },
  {
    path: '/pickups',
    label: 'Lịch lấy xe',
    icon: <CarOutlined />,
    description: 'Đăng ký giờ lấy xe sáng mai trước 21:30. Chỉ dành cho người có xe đã được duyệt.',
  },
  {
    path: '/tickets',
    label: 'Yêu cầu hỗ trợ',
    icon: <ToolOutlined />,
    description: 'Báo sự cố trong phòng kèm ảnh hoặc video, theo dõi tiến độ xử lý.',
  },
  {
    path: '/announcements',
    label: 'Thông báo tòa',
    icon: <NotificationOutlined />,
    description: 'Thông báo chung từ quản lý tòa nhà.',
  },
  {
    path: '/market',
    label: 'Chợ chung cư',
    icon: <ShopOutlined />,
    description: 'Mua bán, pass lại đồ dùng với mọi người trong tòa.',
  },
  {
    path: '/chat',
    label: 'Tin nhắn',
    icon: <MessageOutlined />,
    description: 'Nhóm chat chung của tòa và nhắn tin riêng.',
  },
]

// Người đã chuyển đi chỉ còn xem hóa đơn cũ
const formerTenantMenu: NavItem[] = tenantMenu.filter((item) => ['/', '/my-room', '/invoices'].includes(item.path))

const managerMenu: NavItem[] = [
  { path: '/', label: 'Tổng quan', icon: <AppstoreOutlined />, description: 'Tình hình tòa nhà' },
  {
    path: '/rooms',
    label: 'Phòng',
    icon: <ApartmentOutlined />,
    description: 'Danh sách phòng, trạng thái trống / đang thuê / đang sửa.',
  },
  {
    path: '/tenants',
    label: 'Người thuê',
    icon: <TeamOutlined />,
    description: 'Tạo tài khoản người thuê, hợp đồng, tiền cọc, bàn giao khi chuyển đi.',
  },
  {
    path: '/billing',
    label: 'Chốt số & hóa đơn',
    icon: <FileTextOutlined />,
    description: 'Nhập chỉ số điện nước cuối tháng, tạo và phát hành hóa đơn, xác nhận thanh toán.',
  },
  {
    path: '/prices',
    label: 'Bảng giá',
    icon: <DollarOutlined />,
    description: 'Đơn giá điện, nước, vệ sinh, gửi xe, giặt sấy, internet, thang máy.',
  },
  {
    path: '/pickups',
    label: 'Lịch lấy xe',
    icon: <ScheduleOutlined />,
    description: 'Danh sách xe sáng mai sắp theo giờ, duyệt biển số xe.',
  },
  {
    path: '/vehicles',
    label: 'Xe đăng ký',
    icon: <CarOutlined />,
    description: 'Duyệt biển số người thuê tự khai, nhập xe cho người ở, hủy đăng ký.',
  },
  {
    path: '/tickets',
    label: 'Yêu cầu hỗ trợ',
    icon: <ToolOutlined />,
    description: 'Tiếp nhận và xử lý phiếu hỗ trợ của người thuê.',
  },
  {
    path: '/announcements',
    label: 'Thông báo tòa',
    icon: <NotificationOutlined />,
    description: 'Đăng và ghim thông báo chung cho cả tòa.',
  },
  {
    path: '/market',
    label: 'Chợ chung cư',
    icon: <ShopOutlined />,
    description: 'Xem và gỡ bài vi phạm, xử lý báo cáo.',
  },
  {
    path: '/chat',
    label: 'Tin nhắn',
    icon: <MessageOutlined />,
    description: 'Nhóm chat chung của tòa và nhắn tin riêng.',
  },
  {
    path: '/settings',
    label: 'Cài đặt tòa',
    icon: <SettingOutlined />,
    description: 'Đơn giá dịch vụ, tài khoản ngân hàng nhận tiền, giờ chốt xe, hạn thanh toán.',
  },
]

const adminMenu: NavItem[] = [
  { path: '/', label: 'Tổng quan', icon: <AppstoreOutlined />, description: 'Tổng quan hệ thống' },
  {
    path: '/buildings',
    label: 'Tòa nhà',
    icon: <BankOutlined />,
    description: 'Thêm, sửa các tòa nhà trong hệ thống.',
  },
  {
    path: '/managers',
    label: 'Tài khoản quản lý',
    icon: <UserSwitchOutlined />,
    description: 'Tạo, khóa tài khoản quản lý và gán quản lý vào tòa.',
  },
  { path: '/market', label: 'Chợ chung cư', icon: <ShopOutlined />, description: 'Gỡ bài vi phạm ở mọi tòa.' },
]

export function menuFor(profile: Profile): NavItem[] {
  if (profile.user.role === 'ADMIN') return adminMenu
  if (profile.user.role === 'MANAGER') return managerMenu
  if (profile.readOnly) return formerTenantMenu
  // Lịch lấy xe chỉ hiện cho người có ít nhất một xe đã được duyệt (SPEC mục 4)
  return profile.hasApprovedVehicle ? tenantMenu : tenantMenu.filter((item) => item.path !== '/pickups')
}

/** Một mục trên thanh điều hướng dưới (người thuê, điện thoại) */
export interface BottomNavItem {
  path: string
  label: string
  icon: ReactNode
  /** Icon khi đang chọn (kiểu Filled) */
  activeIcon: ReactNode
}

/**
 * 4 mục chính của thanh dưới (mục thứ 5 "Thêm" do BottomNav tự thêm).
 * Chỉ người thuê đang ở mới có thanh dưới. Không có xe đã duyệt thì "Lấy xe" đổi thành "Chợ" (SPEC mục 4).
 */
export function bottomNavFor(profile: Profile): BottomNavItem[] | null {
  if (profile.user.role !== 'TENANT' || profile.readOnly) return null
  const third: BottomNavItem = profile.hasApprovedVehicle
    ? { path: '/pickups', label: 'Lấy xe', icon: <CarOutlined />, activeIcon: <CarFilled /> }
    : { path: '/market', label: 'Chợ', icon: <ShopOutlined />, activeIcon: <ShopFilled /> }
  return [
    { path: '/', label: 'Trang chủ', icon: <HomeOutlined />, activeIcon: <HomeFilled /> },
    { path: '/invoices', label: 'Hóa đơn', icon: <FileTextOutlined />, activeIcon: <FileTextFilled /> },
    third,
    { path: '/chat', label: 'Tin nhắn', icon: <MessageOutlined />, activeIcon: <MessageFilled /> },
  ]
}

/** Mục đang chọn theo đường dẫn (mục dài nhất khớp; "/" chỉ khớp đúng trang chủ) */
export function activePath(paths: string[], pathname: string) {
  return paths
    .filter((p) => (p === '/' ? pathname === '/' : pathname === p || pathname.startsWith(`${p}/`)))
    .sort((a, b) => b.length - a.length)[0]
}
