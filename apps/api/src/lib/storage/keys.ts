const SAFE_KEY = /^[a-z0-9._-]+(\/[a-z0-9._-]+)*$/

export function isSafeKey(key: string): boolean {
  if (!SAFE_KEY.test(key)) return false
  return key.split('/').every((part) => part !== '.' && part !== '..')
}

const MIME_BY_EXT: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
  txt: 'text/plain; charset=utf-8'
}

export function mimeFromKey(key: string): string {
  const dot = key.lastIndexOf('.')
  if (dot < 0) return 'application/octet-stream'
  return MIME_BY_EXT[key.slice(dot + 1)] ?? 'application/octet-stream'
}
