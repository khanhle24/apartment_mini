import { theme as antdTheme, type ThemeConfig } from 'antd'

/**
 * Design tokens của Chung Cư Mini — tài liệu: docs/design-system.md
 * Ba lớp: palette (giá trị thô) → semantic (theo mục đích, có sáng/tối) → theme Ant Design.
 * Component chỉ dùng lớp semantic (qua theme.useToken() hoặc CSS variables trong tokens.css),
 * không dùng palette hay mã hex trực tiếp.
 * Mọi cặp chữ/nền dưới đây đã kiểm tra đạt WCAG AA (≥ 4,5:1), xem bảng trong tài liệu.
 */

/** Lớp 1 — giá trị thô (Tailwind slate/sky/violet/green/amber/red). Không dùng trực tiếp trong component. */
export const palette = {
  white: '#ffffff',
  slate50: '#f8fafc',
  slate100: '#f1f5f9',
  slate200: '#e2e8f0',
  slate300: '#cbd5e1',
  slate400: '#94a3b8',
  slate500: '#64748b',
  slate600: '#475569',
  slate700: '#334155',
  slate800: '#1e293b',
  slate900: '#0f172a',
  ink900: '#111827',
  ink950: '#0b1220',
  sky100: '#e0f2fe',
  sky300: '#7dd3fc',
  sky400: '#38bdf8',
  sky500: '#0ea5e9',
  sky700: '#0369a1',
  sky800: '#075985',
  sky900: '#0c4a6e',
  sky950: '#082f49',
  violet100: '#ede9fe',
  violet300: '#c4b5fd',
  violet400: '#a78bfa',
  violet600: '#7c3aed',
  violet700: '#6d28d9',
  violet800: '#5b21b6',
  violet950: '#2e1065',
  green100: '#dcfce7',
  green300: '#86efac',
  green400: '#4ade80',
  green700: '#15803d',
  green800: '#166534',
  green950: '#052e16',
  amber100: '#fef3c7',
  amber300: '#fcd34d',
  amber400: '#fbbf24',
  amber700: '#b45309',
  amber800: '#92400e',
  amber950: '#451a03',
  red100: '#fee2e2',
  red300: '#fca5a5',
  red400: '#f87171',
  red600: '#dc2626',
  red700: '#b91c1c',
  red800: '#991b1b',
  red950: '#450a0a',
} as const

export type ThemeMode = 'light' | 'dark'

/** Lớp 2 — semantic. Tên giống nhau ở hai chế độ, chỉ giá trị đổi. */
export interface SemanticColors {
  /** Nền trang */
  bgPage: string
  /** Nền thẻ, bảng, modal */
  bgSurface: string
  /** Nền nhạt: hàng bảng khi hover, ô thống kê */
  bgSubtle: string
  border: string
  borderStrong: string
  /** Chữ chính */
  text: string
  /** Chữ phụ: mô tả, nhãn */
  textSecondary: string
  /** Chú thích, metadata. Chỉ đặt trên bgSurface/bgPage */
  textCaption: string
  /** Chữ bị vô hiệu hóa (WCAG không yêu cầu tương phản) */
  textDisabled: string
  /** Màu hành động chính: nút, link, focus */
  primary: string
  primaryHover: string
  primaryActive: string
  /** Chữ/icon trên nền primary */
  onPrimary: string
  primarySoft: string
  primarySoftText: string
  /** Màu nhận diện (logo, minh họa, biểu đồ). KHÔNG dùng làm nền cho chữ nhỏ */
  brand: string
  /** Điểm nhấn tím: Chợ, nhãn "Pass đồ", phần nổi bật */
  accent: string
  accentHover: string
  onAccent: string
  accentSoft: string
  accentSoftText: string
  success: string
  successSoft: string
  successSoftText: string
  warning: string
  warningSoft: string
  warningSoftText: string
  danger: string
  /** Nền đặc cho badge/nút nguy hiểm (chữ trắng) */
  dangerSolid: string
  dangerSoft: string
  dangerSoftText: string
  neutralSoft: string
  neutralSoftText: string
}

export const semantic: Record<ThemeMode, SemanticColors> = {
  light: {
    bgPage: palette.slate50,
    bgSurface: palette.white,
    bgSubtle: palette.slate100,
    border: palette.slate200,
    borderStrong: palette.slate300,
    text: palette.slate900,
    textSecondary: palette.slate600,
    textCaption: palette.slate500,
    textDisabled: palette.slate400,
    primary: palette.sky700,
    primaryHover: palette.sky800,
    primaryActive: palette.sky900,
    onPrimary: palette.white,
    primarySoft: palette.sky100,
    primarySoftText: palette.sky800,
    brand: palette.sky500,
    accent: palette.violet600,
    accentHover: palette.violet700,
    onAccent: palette.white,
    accentSoft: palette.violet100,
    accentSoftText: palette.violet800,
    success: palette.green700,
    successSoft: palette.green100,
    successSoftText: palette.green800,
    warning: palette.amber700,
    warningSoft: palette.amber100,
    warningSoftText: palette.amber800,
    danger: palette.red700,
    dangerSolid: palette.red700,
    dangerSoft: palette.red100,
    dangerSoftText: palette.red800,
    neutralSoft: palette.slate100,
    neutralSoftText: palette.slate700,
  },
  dark: {
    bgPage: palette.ink950,
    bgSurface: palette.ink900,
    bgSubtle: palette.slate800,
    border: '#1f2a3c',
    borderStrong: palette.slate700,
    text: palette.slate200,
    textSecondary: palette.slate400,
    textCaption: '#8b9ab0',
    textDisabled: palette.slate500,
    primary: palette.sky400,
    primaryHover: palette.sky300,
    primaryActive: palette.sky500,
    onPrimary: palette.sky950,
    primarySoft: '#0c2a43',
    primarySoftText: palette.sky300,
    brand: palette.sky400,
    accent: palette.violet400,
    accentHover: palette.violet300,
    onAccent: '#1e1033',
    accentSoft: palette.violet950,
    accentSoftText: palette.violet300,
    success: palette.green400,
    successSoft: palette.green950,
    successSoftText: palette.green300,
    warning: palette.amber400,
    warningSoft: palette.amber950,
    warningSoftText: palette.amber300,
    danger: palette.red400,
    dangerSolid: palette.red700,
    dangerSoft: palette.red950,
    dangerSoftText: palette.red300,
    neutralSoft: palette.slate800,
    neutralSoftText: palette.slate300,
  },
}

/** Khoảng cách (px), bội số của 4 */
export const space = { xxs: 4, xs: 8, sm: 12, md: 16, lg: 24, xl: 32, xxl: 48 } as const

export const radius = { sm: 6, md: 10, lg: 14, pill: 999 } as const

/** Thang chữ: [cỡ chữ, chiều cao dòng, độ đậm] */
export const typography = {
  fontFamily: "'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
  display: { fontSize: 32, lineHeight: 40, fontWeight: 700 }, // số tiền lớn
  pageTitle: { fontSize: 24, lineHeight: 32, fontWeight: 700 },
  sectionTitle: { fontSize: 18, lineHeight: 26, fontWeight: 600 },
  body: { fontSize: 15, lineHeight: 24, fontWeight: 400 },
  bodyStrong: { fontSize: 15, lineHeight: 24, fontWeight: 600 },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: 400 },
  /** Nhãn badge, chữ nhỏ nhất được phép */
  micro: { fontSize: 12, lineHeight: 16, fontWeight: 500 },
} as const

/** Breakpoint trùng với Ant Design Grid */
export const breakpoints = { sm: 576, md: 768, lg: 992, xl: 1200 } as const

/** Vùng bấm tối thiểu trên điện thoại */
export const touchTarget = 44

export const shadow = {
  light: {
    sm: '0 1px 2px rgba(15, 23, 42, 0.06)',
    md: '0 4px 12px rgba(15, 23, 42, 0.08)',
    lg: '0 12px 32px rgba(15, 23, 42, 0.16)',
  },
  dark: {
    sm: '0 1px 2px rgba(0, 0, 0, 0.4)',
    md: '0 4px 12px rgba(0, 0, 0, 0.45)',
    lg: '0 12px 32px rgba(0, 0, 0, 0.6)',
  },
} as const

export const motion = { fast: '120ms', base: '200ms', slow: '300ms', ease: 'cubic-bezier(0.2, 0, 0, 1)' } as const

/** Badge trạng thái: tông màu + kiểu nền. Icon đi kèm quy định trong components/StatusBadge (xem tài liệu). */
export type Tone = 'neutral' | 'primary' | 'accent' | 'success' | 'warning' | 'danger'
export type BadgeVariant = 'soft' | 'solid' | 'outline' | 'dashed'
export interface StatusStyle {
  tone: Tone
  variant: BadgeVariant
  label: string
}

export const statusStyles = {
  invoice: {
    DRAFT: { tone: 'neutral', variant: 'dashed', label: 'Nháp' },
    UNPAID: { tone: 'primary', variant: 'soft', label: 'Chưa thanh toán' },
    PARTIAL: { tone: 'warning', variant: 'soft', label: 'Thanh toán một phần' },
    PAID: { tone: 'success', variant: 'soft', label: 'Đã thanh toán' },
    OVERDUE: { tone: 'danger', variant: 'solid', label: 'Quá hạn' },
    CANCELLED: { tone: 'neutral', variant: 'soft', label: 'Đã hủy' },
  },
  room: {
    VACANT: { tone: 'success', variant: 'soft', label: 'Trống' },
    OCCUPIED: { tone: 'primary', variant: 'soft', label: 'Đang thuê' },
    MAINTENANCE: { tone: 'warning', variant: 'soft', label: 'Đang sửa chữa' },
  },
  ticket: {
    NEW: { tone: 'primary', variant: 'solid', label: 'Mới' },
    IN_PROGRESS: { tone: 'warning', variant: 'soft', label: 'Đang xử lý' },
    DONE: { tone: 'success', variant: 'soft', label: 'Hoàn thành' },
    REJECTED: { tone: 'neutral', variant: 'outline', label: 'Từ chối' },
  },
  listing: {
    ACTIVE: { tone: 'success', variant: 'soft', label: 'Đang bán' },
    SOLD_OUT: { tone: 'neutral', variant: 'soft', label: 'Hết hàng' },
    EXPIRED: { tone: 'warning', variant: 'outline', label: 'Hết hạn' },
    WITHDRAWN: { tone: 'neutral', variant: 'outline', label: 'Đã gỡ' },
    REMOVED: { tone: 'danger', variant: 'soft', label: 'Bị gỡ' },
  },
  /** Nhãn bài cho tặng miễn phí */
  giveaway: { tone: 'accent', variant: 'soft', label: 'Pass đồ' },
} satisfies Record<string, Record<string, StatusStyle> | StatusStyle>

/** Lấy màu nền/chữ/viền cho một badge theo chế độ */
export function badgeColors(style: Pick<StatusStyle, 'tone' | 'variant'>, mode: ThemeMode = 'light') {
  const c = semantic[mode]
  const map: Record<Tone, { solid: string; onSolid: string; soft: string; softText: string; line: string }> = {
    neutral: {
      solid: c.textSecondary,
      onSolid: c.bgSurface,
      soft: c.neutralSoft,
      softText: c.neutralSoftText,
      line: c.borderStrong,
    },
    primary: {
      solid: c.primary,
      onSolid: c.onPrimary,
      soft: c.primarySoft,
      softText: c.primarySoftText,
      line: c.primary,
    },
    accent: { solid: c.accent, onSolid: c.onAccent, soft: c.accentSoft, softText: c.accentSoftText, line: c.accent },
    success: {
      solid: c.success,
      onSolid: c.bgSurface,
      soft: c.successSoft,
      softText: c.successSoftText,
      line: c.success,
    },
    warning: {
      solid: c.warning,
      onSolid: c.bgSurface,
      soft: c.warningSoft,
      softText: c.warningSoftText,
      line: c.warning,
    },
    danger: {
      solid: c.dangerSolid,
      onSolid: palette.white,
      soft: c.dangerSoft,
      softText: c.dangerSoftText,
      line: c.danger,
    },
  }
  const t = map[style.tone]
  switch (style.variant) {
    case 'solid':
      return { background: t.solid, color: t.onSolid, borderColor: t.solid, borderStyle: 'solid' }
    case 'soft':
      return { background: t.soft, color: t.softText, borderColor: 'transparent', borderStyle: 'solid' }
    case 'outline':
      return { background: 'transparent', color: c.textSecondary, borderColor: t.line, borderStyle: 'solid' }
    case 'dashed':
      return { background: 'transparent', color: c.textSecondary, borderColor: t.line, borderStyle: 'dashed' }
  }
}

/** Lớp 3 — theme Ant Design cho từng chế độ */
export function buildTheme(mode: ThemeMode): ThemeConfig {
  const c = semantic[mode]
  return {
    algorithm: mode === 'dark' ? antdTheme.darkAlgorithm : antdTheme.defaultAlgorithm,
    token: {
      colorPrimary: c.primary,
      colorInfo: c.primary,
      colorSuccess: c.success,
      colorWarning: c.warning,
      colorError: c.danger,
      colorInfoBg: c.primarySoft,
      colorInfoBorder: c.primarySoft,
      colorSuccessBg: c.successSoft,
      colorSuccessBorder: c.successSoft,
      colorWarningBg: c.warningSoft,
      colorWarningBorder: c.warningSoft,
      colorErrorBg: c.dangerSoft,
      colorErrorBorder: c.dangerSoft,
      colorLink: c.primary,
      colorLinkHover: c.primaryHover,
      colorTextLightSolid: c.onPrimary,
      colorBgLayout: c.bgPage,
      colorBgContainer: c.bgSurface,
      colorBgElevated: c.bgSurface,
      colorBorder: c.borderStrong,
      colorBorderSecondary: c.border,
      colorText: c.text,
      colorTextSecondary: c.textSecondary,
      colorTextTertiary: c.textCaption,
      colorTextDescription: c.textCaption,
      colorTextPlaceholder: c.textCaption,
      colorTextDisabled: c.textDisabled,
      fontFamily: typography.fontFamily,
      fontSize: typography.body.fontSize,
      fontSizeHeading1: typography.display.fontSize,
      fontSizeHeading2: typography.pageTitle.fontSize,
      fontSizeHeading3: 20,
      fontSizeHeading4: typography.sectionTitle.fontSize,
      fontSizeHeading5: 16,
      borderRadius: radius.md,
      borderRadiusSM: radius.sm,
      borderRadiusLG: radius.lg,
      controlHeight: 40,
      controlHeightLG: touchTarget + 4,
      controlHeightSM: 32,
      boxShadow: shadow[mode].lg,
      boxShadowSecondary: shadow[mode].md,
      motionDurationMid: '0.2s',
      wireframe: false,
    },
    components: {
      Layout: {
        headerBg: c.bgSurface,
        siderBg: c.bgSurface,
        bodyBg: c.bgPage,
        headerHeight: 64,
        headerPadding: '0 16px',
      },
      Menu: {
        itemBg: c.bgSurface,
        itemSelectedBg: c.primarySoft,
        itemSelectedColor: c.primarySoftText,
        itemBorderRadius: 8,
        itemHeight: touchTarget,
      },
      Card: { borderRadiusLG: radius.lg },
      Button: { fontWeight: 600, primaryShadow: 'none', defaultShadow: 'none' },
      Table: { headerBg: c.bgSubtle, headerColor: c.textSecondary, rowHoverBg: c.bgSubtle },
      Tag: { defaultBg: c.neutralSoft, defaultColor: c.neutralSoftText },
      Tabs: { itemColor: c.textSecondary },
      Statistic: { contentFontSize: 24 },
    },
  }
}

export const lightTheme = buildTheme('light')
export const darkTheme = buildTheme('dark')

/**
 * CSS variables sinh từ cùng nguồn token, dùng trong styles.css (vd `var(--color-primary)`).
 * Tên: --color-<tên semantic dạng kebab>, --space-*, --radius-*, --shadow-*.
 */
export function cssVariables(mode: ThemeMode): Record<string, string> {
  const kebab = (s: string) => s.replace(/[A-Z]/g, (m) => `-${m.toLowerCase()}`)
  const vars: Record<string, string> = {}
  for (const [k, v] of Object.entries(semantic[mode])) vars[`--color-${kebab(k)}`] = v
  for (const [k, v] of Object.entries(space)) vars[`--space-${k}`] = `${v}px`
  for (const [k, v] of Object.entries(radius)) vars[`--radius-${k}`] = `${v}px`
  for (const [k, v] of Object.entries(shadow[mode])) vars[`--shadow-${k}`] = v
  vars['--font-family'] = typography.fontFamily
  vars['--touch-target'] = `${touchTarget}px`
  return vars
}

/** Gắn CSS variables và data-theme lên <html>; gọi lại khi đổi chế độ sáng/tối */
export function applyCssVariables(mode: ThemeMode) {
  const root = document.documentElement
  for (const [k, v] of Object.entries(cssVariables(mode))) root.style.setProperty(k, v)
  root.dataset.theme = mode
  root.style.colorScheme = mode
}

/** Giữ tương thích: main.tsx đang dùng `theme` (chế độ sáng) */
export const theme = lightTheme

/** @deprecated Dùng semantic[mode] hoặc theme.useToken(). Giữ lại cho mã cũ. */
export const colors = {
  primary: semantic.light.primary,
  primaryDark: semantic.light.primaryHover,
  primarySoft: semantic.light.primarySoft,
  background: semantic.light.bgPage,
  text: semantic.light.text,
  muted: semantic.light.textSecondary,
}
