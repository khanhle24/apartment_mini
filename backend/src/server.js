import { createApp } from './app.js'
import { config } from './config.js'
import { prisma } from './lib/prisma.js'

const app = createApp()
const server = app.listen(config.port, () => {
  console.log(`API đang chạy tại http://localhost:${config.port}/api/health`)
})

async function shutdown() {
  server.close(async () => {
    await prisma.$disconnect()
    process.exit(0)
  })
}

process.on('SIGINT', shutdown)
process.on('SIGTERM', shutdown)
