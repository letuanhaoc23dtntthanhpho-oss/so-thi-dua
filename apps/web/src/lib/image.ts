import compress from 'browser-image-compression'

function readBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader()
    r.onload = () => resolve(String(r.result).replace(/^data:[^,]*,/, ''))
    r.onerror = () => reject(r.error ?? new Error('Không đọc được ảnh'))
    r.readAsDataURL(blob)
  })
}

/** Nén ảnh về JPEG ≤ 1568px và trả base64 không có tiền tố `data:`. */
export async function compressImage(file: File): Promise<string> {
  const out = await compress(file, {
    maxWidthOrHeight: 1568,
    initialQuality: 0.8,
    fileType: 'image/jpeg',
    useWebWorker: false
  })
  return readBase64(out)
}
