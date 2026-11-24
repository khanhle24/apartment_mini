// Kênh realtime (Socket.IO) từ server tới trình duyệt. Chỉ server gửi xuống; client không gửi được gì lên.
// Mỗi người dùng vào phòng riêng `user:<id>`, nên chỉ nhận thông báo của chính mình.
import { Server } from 'socket.io'
import { config } from '../config.js'
import { logger } from './logger.js'
import { prisma } from './prisma.js'
import { verifyAccessToken } from './tokens.js'

let io = null

export function initRealtime(httpServer) {
  io = new Server(httpServer, {
    serveClient: false,
    cors: { origin: config.clientOrigin },
    // Client không được gửi dữ liệu lớn lên server
    maxHttpBufferSize: 1_000,
  })

  io.use(async (socket, next) => {
    try {
      const claims = verifyAccessToken(String(socket.handshake.auth?.token ?? ''))
      const user = await prisma.user.findUnique({ where: { id: claims.userId }, select: { id: true, isActive: true } })
      if (!user?.isActive) return next(new Error('unauthorized'))
      socket.data.userId = user.id
      socket.data.exp = claims.exp
      next()
    } catch {
      next(new Error('unauthorized'))
    }
  })

  io.on('connection', (socket) => {
    socket.join(`user:${socket.data.userId}`)
    // Token hết hạn thì ngắt: client làm mới token rồi nối lại, nên tài khoản bị khóa không nhận được lâu
    const timer = setTimeout(() => socket.disconnect(true), Math.max(1, socket.data.exp * 1000 - Date.now()))
    socket.on('disconnect', () => clearTimeout(timer))
  })

  logger.info('Kênh realtime (Socket.IO) đã bật')
  return io
}

export function emitToUser(userId, event, payload) {
  io?.to(`user:${userId}`).emit(event, payload)
}

/** Gửi một sự kiện tới nhiều người cùng lúc (mỗi thiết bị chỉ nhận một lần). */
export function emitToUsers(userIds, event, payload) {
  if (!io || !userIds.length) return
  io.to(userIds.map((id) => `user:${id}`)).emit(event, payload)
}

export async function closeRealtime() {
  if (io) await io.close()
  io = null
}
