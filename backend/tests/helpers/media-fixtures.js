// Tệp mẫu nhỏ có đúng chữ ký đầu tệp (đủ để qua bước nhận dạng nội dung)
const pad = (head, total = 64) => Buffer.concat([Buffer.from(head), Buffer.alloc(Math.max(0, total - head.length), 1)])

export const JPEG = pad([0xff, 0xd8, 0xff, 0xe0])
export const PNG = pad([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
export const MP4 = pad(Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypisom')]))
export const HEIC = pad(Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypheic')]))
export { pad }
