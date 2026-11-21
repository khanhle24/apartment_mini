function required(name) {
  const value = process.env[name]
  if (!value) throw new Error(`Thiếu biến môi trường ${name} (xem backend/.env.example)`)
  return value
}

export const config = {
  port: Number(process.env.PORT || 3001),
  isProduction: process.env.NODE_ENV === 'production',
  clientOrigin: process.env.CLIENT_ORIGIN || 'http://localhost:5173',
  jwt: {
    accessSecret: required('JWT_ACCESS_SECRET'),
    refreshSecret: required('JWT_REFRESH_SECRET'),
    accessTtl: process.env.JWT_ACCESS_TTL || '15m',
    refreshDays: Number(process.env.JWT_REFRESH_DAYS || 7),
  },
  timezone: 'Asia/Ho_Chi_Minh',
}
