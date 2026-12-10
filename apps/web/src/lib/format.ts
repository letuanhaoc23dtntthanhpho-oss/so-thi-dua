const VN_DATE_TIME = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hourCycle: 'h23'
})

/** `HH:mm dd/MM/yyyy` theo giờ Việt Nam (UTC+7) từ chuỗi ISO UTC. */
export function formatVnDateTime(iso: string): string {
  const parts: Record<string, string> = {}
  for (const p of VN_DATE_TIME.formatToParts(new Date(iso))) parts[p.type] = p.value
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}/${parts.year}`
}

/** `dd/MM/yyyy` theo giờ Việt Nam. */
export function formatVnDate(iso: string): string {
  return formatVnDateTime(iso).slice(6)
}

const VN_SHORT = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Asia/Ho_Chi_Minh',
  hour: '2-digit',
  minute: '2-digit',
  day: '2-digit',
  month: '2-digit',
  hourCycle: 'h23'
})

/** `HH:mm dd/MM` theo giờ Việt Nam. */
export function formatVnShort(iso: string): string {
  const parts: Record<string, string> = {}
  for (const p of VN_SHORT.formatToParts(new Date(iso))) parts[p.type] = p.value
  return `${parts.hour}:${parts.minute} ${parts.day}/${parts.month}`
}

/** `HH:mm` theo giờ Việt Nam. */
export function formatVnTime(iso: string): string {
  return formatVnShort(iso).slice(0, 5)
}
