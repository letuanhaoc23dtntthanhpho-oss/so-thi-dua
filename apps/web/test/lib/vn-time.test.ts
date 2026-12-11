import dayjs from 'dayjs'
import { expect, it } from 'vitest'
import { fromVnPicker, toVnPicker } from '../../src/lib/vn-time'

it('chọn 14:00 giờ VN gửi 07:00Z bất kể múi giờ thiết bị', () => {
  expect(fromVnPicker(dayjs('2026-12-11T14:00:00')).toISOString()).toBe('2026-12-11T07:00:00.000Z')
})

it('hiển thị thời điểm 07:00Z là 14:00 giờ VN', () => {
  const v = toVnPicker(new Date('2026-12-11T07:00:00Z'))
  expect(v.format('HH:mm DD/MM/YYYY')).toBe('14:00 11/12/2026')
})

it('khứ hồi giữ nguyên thời điểm; qua nửa đêm VN đổi ngày đúng', () => {
  const at = new Date('2026-12-11T18:30:00Z') // 01:30 12/12 giờ VN
  expect(toVnPicker(at).format('HH:mm DD/MM')).toBe('01:30 12/12')
  expect(fromVnPicker(toVnPicker(at)).toISOString()).toBe(at.toISOString())
})
