import assert from 'node:assert/strict'
import fs from 'node:fs'
import { beforeEach, describe, test } from 'node:test'
import { signMediaPath, verifyMediaSignature } from '../src/lib/signedMedia.js'
import { absolutePath } from '../src/lib/storage.js'
import { cleanupOrphans } from '../src/modules/media/media.service.js'
import { prisma, resetDb } from './helpers/db.js'
import { HEIC, JPEG, MP4, PNG, pad } from './helpers/media-fixtures.js'
import { createBuilding, createManager, createTenant, createUser, loginAs } from './helpers/factory.js'

let A, B, users, as
const authed = (who) => ({ Authorization: `Bearer ${as[who].token}` })
const upload = (who, buf, { name = 'anh.jpg', type = 'image/jpeg', fields = {} } = {}) => {
  let req = as[who].agent.post('/api/media').set(authed(who))
  for (const [k, v] of Object.entries(fields)) req = req.field(k, String(v))
  return req.attach('file', buf, { filename: name, contentType: type })
}

beforeEach(async () => {
  await resetDb()
  A = await createBuilding('Tòa A')
  B = await createBuilding('Tòa B')
  users = {
    managerA: await createManager(A),
    managerB: await createManager(B),
    tenantA: await createTenant(A, { roomCode: 'P101' }),
    other: await createTenant(A, { roomCode: 'P102' }),
    former: await createTenant(A, { roomCode: 'P103', status: 'LEFT' }),
    admin: await createUser({ role: 'ADMIN' }),
  }
  as = {}
  for (const key of Object.keys(users)) as[key] = await loginAs(users[key])
})

describe('Tải ảnh / video lên', () => {
  test('ma trận quyền: người thuê đang ở được; người đã chuyển đi, chưa đăng nhập không; quản lý phải chọn tòa mình', async () => {
    const ok = await upload('tenantA', JPEG)
    assert.equal(ok.status, 201, JSON.stringify(ok.body))
    assert.equal(ok.body.kind, 'IMAGE')
    assert.equal(ok.body.mime, 'image/jpeg')
    const row = await prisma.mediaFile.findUniqueOrThrow({ where: { id: ok.body.id } })
    assert.equal(row.buildingId, A.id)
    assert.equal(row.uploadedById, users.tenantA.id)
    assert.ok(fs.existsSync(absolutePath(row.storageKey)))
    assert.match(row.storageKey, /^\d{4}\/\d{2}\/[0-9a-f-]{36}\.jpg$/, 'tên tệp do server đặt')

    assert.equal((await upload('former', JPEG)).status, 403)
    assert.equal((await as.admin.agent.post('/api/media').attach('file', JPEG, 'a.jpg')).status, 401)
    assert.equal((await upload('managerA', JPEG)).status, 400, 'thiếu buildingId')
    assert.equal((await upload('managerA', JPEG, { fields: { buildingId: B.id } })).status, 403)
    assert.equal((await upload('managerA', JPEG, { fields: { buildingId: A.id } })).status, 201)
    assert.equal(
      (await upload('admin', PNG, { name: 'a.png', type: 'image/png', fields: { buildingId: B.id } })).status,
      201,
    )
  })

  test('nhận dạng theo nội dung: HTML, SVG, chương trình đội lốt .jpg bị từ chối; HEIC báo riêng', async () => {
    const html = Buffer.from('<html><script>alert(1)</script></html> '.repeat(3))
    const svg = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>')
    const exe = pad([0x4d, 0x5a, 0x90, 0x00])
    for (const buf of [html, svg, exe]) {
      const res = await upload('tenantA', buf, { name: 'anh.jpg', type: 'image/jpeg' })
      assert.equal(res.status, 400, buf.subarray(0, 10).toString())
    }
    const heic = await upload('tenantA', HEIC)
    assert.equal(heic.status, 400)
    assert.match(heic.body.error, /HEIC/)
    assert.equal(await prisma.mediaFile.count(), 0)
    // Tệp đúng định dạng nhưng sai tên/Content-Type vẫn nhận theo nội dung thật
    const png = await upload('tenantA', PNG, { name: 'x.txt', type: 'text/plain' })
    assert.equal(png.status, 201)
    assert.equal(png.body.mime, 'image/png')
  })

  test('giới hạn dung lượng: ảnh ≤ 10MB; video MP4 được nhận', async () => {
    const big = Buffer.concat([JPEG, Buffer.alloc(10 * 1024 * 1024)])
    const res = await upload('tenantA', big)
    assert.equal(res.status, 400)
    assert.match(res.body.error, /10MB/)
    const video = await upload('tenantA', MP4, { name: 'v.mp4', type: 'video/mp4' })
    assert.equal(video.status, 201)
    assert.equal(video.body.kind, 'VIDEO')
  })

  test('tối đa 10 tệp chưa dùng mỗi người; xóa bớt thì tải tiếp được; chỉ xóa được tệp của mình', async () => {
    const ids = []
    for (let i = 0; i < 10; i++) ids.push((await upload('tenantA', JPEG)).body.id)
    assert.equal((await upload('tenantA', JPEG)).status, 400)
    assert.equal((await as.other.agent.delete(`/api/media/${ids[0]}`).set(authed('other'))).status, 404)
    assert.equal((await as.tenantA.agent.delete(`/api/media/${ids[0]}`).set(authed('tenantA'))).status, 204)
    assert.equal(await prisma.mediaFile.count({ where: { id: ids[0] } }), 0)
    assert.equal((await upload('tenantA', JPEG)).status, 201)
  })
})

describe('Tải tệp về bằng đường dẫn có chữ ký', () => {
  test('chữ ký hợp lệ tải được; sai chữ ký, hết hạn, sai id, thiếu tham số đều 404', async () => {
    const up = await upload('tenantA', JPEG)
    const id = up.body.id
    const url = up.body.url
    assert.match(url, new RegExp(`^/api/media/${id}\\?exp=\\d+&sig=`))

    // Không cần đăng nhập (thẻ <img> không gửi được token) nhưng phải có chữ ký
    const ok = await as.admin.agent.get(url)
    assert.equal(ok.status, 200)
    assert.equal(ok.headers['content-type'], 'image/jpeg')
    assert.equal(ok.headers['x-content-type-options'], 'nosniff')

    const sig = new URL(url, 'http://x').searchParams.get('sig')
    assert.equal((await as.admin.agent.get(`/api/media/${id}`)).status, 404)
    assert.equal((await as.admin.agent.get(`/api/media/${id}?exp=9999999999&sig=${sig}`)).status, 404, 'đổi hạn')
    assert.equal((await as.admin.agent.get(`/api/media/${id}?exp=1&sig=${sig}`)).status, 404, 'đã hết hạn')
    const other = (await upload('tenantA', JPEG)).body.id
    const exp = new URL(url, 'http://x').searchParams.get('exp')
    assert.equal(
      (await as.admin.agent.get(`/api/media/${other}?exp=${exp}&sig=${sig}`)).status,
      404,
      'chữ ký của tệp khác',
    )
    assert.equal((await as.admin.agent.get(`/api/media/abc?exp=${exp}&sig=${sig}`)).status, 404)
    assert.equal((await as.admin.agent.get(`/api/media/999999?${signMediaPath(999999).split('?')[1]}`)).status, 404)
  })

  test('hàm ký: đúng id, đúng hạn mới hợp lệ', () => {
    const now = Date.UTC(2026, 10, 24)
    const [, query] = signMediaPath(5, now).split('?')
    const p = new URLSearchParams(query)
    assert.equal(verifyMediaSignature(5, p.get('exp'), p.get('sig'), now + 1000), true)
    assert.equal(verifyMediaSignature(6, p.get('exp'), p.get('sig'), now + 1000), false)
    assert.equal(verifyMediaSignature(5, p.get('exp'), p.get('sig'), now + 11 * 60 * 1000), false, 'quá 10 phút')
    assert.equal(verifyMediaSignature(5, p.get('exp'), 'x', now), false)
  })
})

describe('Dọn tệp bỏ dở', () => {
  test('tệp chưa gắn quá 24 giờ bị xóa cả bản ghi lẫn tệp; tệp đã gắn và tệp mới thì giữ', async () => {
    const stale = (await upload('tenantA', JPEG)).body.id
    const fresh = (await upload('tenantA', PNG)).body.id
    const attached = (await upload('tenantA', JPEG)).body.id
    const ticket = await prisma.ticket.create({
      data: {
        buildingId: A.id,
        roomId: (await prisma.room.findFirstOrThrow({ where: { code: 'P101' } })).id,
        createdById: users.tenantA.id,
        title: 't',
        description: 'd',
      },
    })
    await prisma.mediaFile.update({
      where: { id: attached },
      data: { ticketId: ticket.id, createdAt: new Date(Date.now() - 3 * 86_400_000) },
    })
    await prisma.mediaFile.update({ where: { id: stale }, data: { createdAt: new Date(Date.now() - 2 * 86_400_000) } })
    const staleKey = (await prisma.mediaFile.findUniqueOrThrow({ where: { id: stale } })).storageKey

    assert.equal(await cleanupOrphans(), 1)
    assert.equal(await prisma.mediaFile.count({ where: { id: stale } }), 0)
    assert.equal(fs.existsSync(absolutePath(staleKey)), false)
    assert.equal(await prisma.mediaFile.count({ where: { id: { in: [fresh, attached] } } }), 2)
  })
})

describe('Ảnh trong thông báo tòa', () => {
  const post = (body) =>
    as.managerA.agent
      .post('/api/announcements')
      .set(authed('managerA'))
      .send({ buildingId: A.id, title: 'Cắt điện', body: 'Nội dung', ...body })
  const upMgr = async (buf = JPEG) => (await upload('managerA', buf, { fields: { buildingId: A.id } })).body

  test('đăng kèm ảnh; người thuê trong tòa xem được ảnh; ảnh video bị từ chối', async () => {
    const img = await upMgr()
    const res = await post({ imageId: img.id })
    assert.equal(res.status, 201, JSON.stringify(res.body))
    assert.equal(res.body.image.id, img.id)

    const list = await as.tenantA.agent.get('/api/announcements').set(authed('tenantA'))
    assert.equal(list.body.items[0].image.kind, 'IMAGE')
    assert.equal((await as.admin.agent.get(list.body.items[0].image.url)).status, 200)

    const video = await upMgr(MP4)
    assert.equal((await post({ imageId: video.id })).status, 400)
    assert.equal(await prisma.announcement.count(), 1, 'lỗi ảnh thì không đăng')
  })

  test('không dùng được ảnh của người khác hoặc của tòa khác', async () => {
    const theirs = (await upload('managerB', JPEG, { fields: { buildingId: B.id } })).body
    assert.equal((await post({ imageId: theirs.id })).status, 400)
    const tenantFile = (await upload('tenantA', JPEG)).body
    assert.equal((await post({ imageId: tenantFile.id })).status, 400)
  })

  test('đổi ảnh xóa ảnh cũ trên đĩa; bỏ ảnh; xóa thông báo thì xóa cả ảnh', async () => {
    const first = await upMgr()
    const created = await post({ imageId: first.id })
    const firstKey = (await prisma.mediaFile.findUniqueOrThrow({ where: { id: first.id } })).storageKey

    const second = await upMgr(PNG)
    const patch = (body) =>
      as.managerA.agent.patch(`/api/announcements/${created.body.id}`).set(authed('managerA')).send(body)
    const swapped = await patch({ imageId: second.id })
    assert.equal(swapped.status, 200, JSON.stringify(swapped.body))
    assert.equal(swapped.body.image.id, second.id)
    assert.equal(fs.existsSync(absolutePath(firstKey)), false)
    assert.equal(await prisma.mediaFile.count({ where: { id: first.id } }), 0)

    const kept = await patch({ imageId: second.id })
    assert.equal(kept.body.image.id, second.id, 'giữ nguyên khi truyền lại cùng ảnh')
    assert.equal((await patch({ title: 'Đổi tiêu đề' })).body.image.id, second.id, 'không truyền imageId thì giữ ảnh')

    const secondKey = (await prisma.mediaFile.findUniqueOrThrow({ where: { id: second.id } })).storageKey
    const removed = await patch({ imageId: null })
    assert.equal(removed.body.image, null)
    assert.equal(fs.existsSync(absolutePath(secondKey)), false)

    const third = await upMgr()
    await patch({ imageId: third.id })
    const thirdKey = (await prisma.mediaFile.findUniqueOrThrow({ where: { id: third.id } })).storageKey
    assert.equal(
      (await as.managerA.agent.delete(`/api/announcements/${created.body.id}`).set(authed('managerA'))).status,
      204,
    )
    assert.equal(fs.existsSync(absolutePath(thirdKey)), false)
    assert.equal(await prisma.mediaFile.count(), 0)
  })
})

describe('Chống làm đầy ổ đĩa', () => {
  test('tối đa 30 tệp mỗi người trong 24 giờ, kể cả tệp đã gắn vào phiếu', async () => {
    const room = await prisma.room.findFirstOrThrow({ where: { code: 'P101' } })
    const ticket = await prisma.ticket.create({
      data: { buildingId: A.id, roomId: room.id, createdById: users.tenantA.id, title: 't', description: 'd' },
    })
    await prisma.mediaFile.createMany({
      data: Array.from({ length: 30 }, (_, i) => ({
        buildingId: A.id,
        uploadedById: users.tenantA.id,
        kind: 'IMAGE',
        mime: 'image/jpeg',
        size: 10,
        storageKey: `test/da-gan-${i}.jpg`,
        ticketId: ticket.id,
      })),
    })
    const res = await upload('tenantA', JPEG)
    assert.equal(res.status, 400)
    assert.match(res.body.error, /quá nhiều tệp/)
    assert.equal((await upload('other', JPEG)).status, 201, 'người khác không bị ảnh hưởng')
  })

  test('dọn tệp tạm bỏ dở quá 1 giờ, giữ tệp tạm mới', async () => {
    const { sweepTemp, ensureStorage, tmpDir } = await import('../src/lib/storage.js')
    await ensureStorage()
    const oldFile = `${tmpDir()}/bo-do-cu`
    const newFile = `${tmpDir()}/bo-do-moi`
    fs.writeFileSync(oldFile, 'x')
    fs.writeFileSync(newFile, 'x')
    const old = new Date(Date.now() - 2 * 3_600_000)
    fs.utimesSync(oldFile, old, old)
    assert.ok((await sweepTemp()) >= 1)
    assert.equal(fs.existsSync(oldFile), false)
    assert.equal(fs.existsSync(newFile), true)
    fs.rmSync(newFile)
  })
})
