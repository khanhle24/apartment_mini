// Nhận dạng ảnh / video theo nội dung thật của tệp (chữ ký đầu tệp), không tin đuôi tên hay Content-Type do client gửi.
import fs from 'node:fs/promises'

export const IMAGE_MAX_BYTES = 10 * 1024 * 1024
export const VIDEO_MAX_BYTES = 50 * 1024 * 1024

const ascii = (buf, from, to) => buf.subarray(from, to).toString('latin1')

/**
 * @returns {{ kind: 'IMAGE'|'VIDEO', mime: string, ext: string } | { heic: true } | null}
 * Không nhận SVG/HTML/GIF (SVG chạy được script), ảnh HEIC (đa số trình duyệt không hiển thị) và mọi định dạng khác.
 */
export function sniff(buf) {
  if (buf.length < 12) return null
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { kind: 'IMAGE', mime: 'image/jpeg', ext: '.jpg' }
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { kind: 'IMAGE', mime: 'image/png', ext: '.png' }
  }
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 12) === 'WEBP')
    return { kind: 'IMAGE', mime: 'image/webp', ext: '.webp' }
  if (buf[0] === 0x1a && buf[1] === 0x45 && buf[2] === 0xdf && buf[3] === 0xa3) {
    return { kind: 'VIDEO', mime: 'video/webm', ext: '.webm' }
  }
  if (ascii(buf, 4, 8) === 'ftyp') {
    const brand = ascii(buf, 8, 12)
    if (['heic', 'heix', 'hevc', 'hevx', 'mif1', 'msf1'].includes(brand)) return { heic: true }
    if (brand === 'qt  ') return { kind: 'VIDEO', mime: 'video/quicktime', ext: '.mov' }
    // Họ MP4 (isom, mp41, mp42, avc1, M4V...)
    return { kind: 'VIDEO', mime: 'video/mp4', ext: '.mp4' }
  }
  return null
}

export async function sniffFile(filePath) {
  const handle = await fs.open(filePath, 'r')
  try {
    const buf = Buffer.alloc(16)
    const { bytesRead } = await handle.read(buf, 0, 16, 0)
    return sniff(buf.subarray(0, bytesRead))
  } finally {
    await handle.close()
  }
}
