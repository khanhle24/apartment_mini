/** Cạnh dài tối đa của ảnh sau khi nén: đủ nét trên điện thoại, nhẹ hơn ảnh gốc nhiều lần */
const MAX_EDGE = 1600
const QUALITY = 0.82
const COMPRESSIBLE = ['image/jpeg', 'image/png', 'image/webp']

async function decode(
  file: File,
): Promise<{ source: CanvasImageSource; width: number; height: number; close: () => void }> {
  if ('createImageBitmap' in window) {
    // Xoay ảnh theo EXIF (ảnh chụp dọc trên điện thoại) trước khi vẽ
    const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' })
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() }
  }
  const url = URL.createObjectURL(file)
  try {
    const img = new Image()
    img.src = url
    await img.decode()
    return { source: img, width: img.naturalWidth, height: img.naturalHeight, close: () => undefined }
  } finally {
    URL.revokeObjectURL(url)
  }
}

/**
 * Thu nhỏ và nén ảnh ngay trên máy trước khi tải lên: ảnh điện thoại 4–8MB còn khoảng 200–500KB,
 * tải nhanh hơn trên 4G và đỡ tốn ổ máy chủ. Vẽ lại qua canvas cũng bỏ thông tin EXIF (vị trí GPS, đời máy).
 * Gặp lỗi (định dạng lạ, trình duyệt cũ) thì giữ nguyên ảnh gốc.
 */
export async function compressImage(file: File): Promise<File> {
  if (!COMPRESSIBLE.includes(file.type)) return file
  try {
    const { source, width, height, close } = await decode(file)
    const scale = Math.min(1, MAX_EDGE / Math.max(width, height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) return file
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
    close()

    // Ảnh PNG/WebP có thể có nền trong suốt: nén sang WebP để giữ; ảnh chụp (JPEG) giữ JPEG
    const type = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp'
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, QUALITY))
    // Trình duyệt không hỗ trợ định dạng đích thì toBlob trả PNG: bỏ qua, dùng ảnh gốc.
    // Ảnh nén ra không nhỏ hơn vẫn dùng bản vẽ lại (nếu không quá lớn) để chắc chắn đã bỏ vị trí GPS.
    if (!blob || blob.type !== type || blob.size > Math.max(file.size, 1024 * 1024)) return file

    const name = file.name.replace(/\.[^.]+$/, '') + (type === 'image/jpeg' ? '.jpg' : '.webp')
    return new File([blob], name, { type, lastModified: file.lastModified })
  } catch {
    return file
  }
}
