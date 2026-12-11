import dayjs, { type Dayjs } from 'dayjs'
import utc from 'dayjs/plugin/utc'
import timezone from 'dayjs/plugin/timezone'

dayjs.extend(utc)
dayjs.extend(timezone)

export const VN_TZ = 'Asia/Ho_Chi_Minh'
const WALL = 'YYYY-MM-DD HH:mm:ss'

/**
 * Giá trị cho DatePicker: đối tượng dayjs "giờ địa phương" có đồng hồ treo tường = giờ Việt Nam
 * của thời điểm `at`, không phụ thuộc múi giờ thiết bị.
 */
export function toVnPicker(at: Date | number = Date.now()): Dayjs {
  return dayjs(dayjs(at).tz(VN_TZ).format(WALL))
}

/** Ngược lại: giờ treo tường người dùng chọn được hiểu là giờ Việt Nam. */
export function fromVnPicker(v: Dayjs): Date {
  return dayjs.tz(v.format(WALL), VN_TZ).toDate()
}
