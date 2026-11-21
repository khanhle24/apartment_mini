import type { ThemeConfig } from 'antd'

/** Màu chủ đạo: xanh da trời + trắng. Đổi màu toàn app tại đây. */
export const colors = {
  primary: '#0ea5e9',
  primaryDark: '#0284c7',
  primarySoft: '#e0f2fe',
  background: '#f5faff',
  text: '#0f172a',
  muted: '#64748b',
}

export const theme: ThemeConfig = {
  token: {
    colorPrimary: colors.primary,
    colorInfo: colors.primary,
    colorLink: colors.primaryDark,
    colorBgLayout: colors.background,
    colorText: colors.text,
    colorTextSecondary: colors.muted,
    borderRadius: 10,
    fontFamily: "'Be Vietnam Pro', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif",
    fontSize: 15,
    controlHeight: 40,
  },
  components: {
    Layout: { headerBg: '#ffffff', siderBg: '#ffffff', headerHeight: 64, headerPadding: '0 16px' },
    Menu: {
      itemBg: '#ffffff',
      itemSelectedBg: colors.primarySoft,
      itemSelectedColor: colors.primaryDark,
      itemBorderRadius: 8,
      itemHeight: 44,
    },
    Card: { borderRadiusLG: 14 },
    Button: { fontWeight: 500 },
  },
}
