import { z } from 'zod'
import { Gender } from './enums'
import { isDayKey, vnDayKey } from './time'

/** 54 dân tộc Việt Nam (Kinh đứng đầu, còn lại theo thứ tự chữ cái). */
export const ETHNICITIES: readonly string[] = [
  'Kinh',
  'Ba Na',
  'Bố Y',
  'Brâu',
  'Bru - Vân Kiều',
  'Chăm',
  'Chơ Ro',
  'Chu Ru',
  'Chứt',
  'Co',
  'Cơ Ho',
  'Cơ Lao',
  'Cơ Tu',
  'Cống',
  'Dao',
  'Ê Đê',
  'Giáy',
  'Gia Rai',
  'Giẻ Triêng',
  'Hà Nhì',
  'Hoa',
  'Hrê',
  'Khơ Me',
  'Kháng',
  'Khơ Mú',
  'La Chí',
  'La Ha',
  'La Hủ',
  'Lào',
  'Lô Lô',
  'Lự',
  'Mạ',
  'Mảng',
  'Mơ Nông',
  'Mường',
  'Ngái',
  'Nùng',
  'Ơ Đu',
  'Pà Thẻn',
  'Phù Lá',
  'Pu Péo',
  'Rục',
  'Ra Glai',
  'Rơ Măm',
  'Sán Chay',
  'Sán Dìu',
  'Si La',
  'Tà Ôi',
  'Tày',
  'Thái',
  'Thổ',
  'Xinh Mun',
  'Xơ Đăng',
  'Xtiêng'
]

export const GENDER_LABEL: Record<Gender, string> = {
  [Gender.MALE]: 'Nam',
  [Gender.FEMALE]: 'Nữ'
}

/** Tuổi cho phép của học sinh (tính theo ngày hôm nay giờ VN). */
export const STUDENT_AGE_MIN = 9
export const STUDENT_AGE_MAX = 22

/** Tuổi (số năm tròn) của người sinh `dob` (`YYYY-MM-DD`) tại ngày `today` (`YYYY-MM-DD`). */
export function ageOnDay(dob: string, today: string): number {
  const [by, bm, bd] = dob.split('-').map(Number) as [number, number, number]
  const [ty, tm, td] = today.split('-').map(Number) as [number, number, number]
  return ty - by - (tm < bm || (tm === bm && td < bd) ? 1 : 0)
}

/** Ngày sinh hợp lệ: đúng ngày có thật, tuổi 9..22 tại `today`. */
export function isStudentBirthDate(dob: string, today: string = vnDayKey(new Date())): boolean {
  if (!isDayKey(dob)) return false
  const age = ageOnDay(dob, today)
  return age >= STUDENT_AGE_MIN && age <= STUDENT_AGE_MAX
}

export const NATIONAL_ID_RE = /^\d{12}$/
export const PHONE_RE = /^0\d{9}$/

const gender = z.enum([Gender.MALE, Gender.FEMALE], { error: 'Vui lòng chọn giới tính' })
const dateOfBirth = z
  .string()
  .refine(isDayKey, 'Ngày sinh không hợp lệ')
  .refine(
    (v) => !isDayKey(v) || isStudentBirthDate(v),
    `Tuổi học sinh phải từ ${STUDENT_AGE_MIN} đến ${STUDENT_AGE_MAX}`
  )
const ethnicity = z.string().refine((v) => ETHNICITIES.includes(v), 'Dân tộc không hợp lệ')
const nationalId = z.string().regex(NATIONAL_ID_RE, 'Số CCCD gồm đúng 12 chữ số')
const phone = z.union([
  z.string().regex(PHONE_RE, 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0'),
  z.literal('')
])
const parentPhone = z.string().regex(PHONE_RE, 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0')

/** Hồ sơ học sinh (D-105). `dateOfBirth`: `YYYY-MM-DD`. */
export const studentProfileSchema = z.object({
  gender,
  dateOfBirth,
  ethnicity,
  nationalId,
  phone: phone.optional(),
  parentPhone
})
export type StudentProfileInput = z.infer<typeof studentProfileSchema>

export type StudentProfileDto = {
  userId: string
  fullName: string
  email: string
  className: string | null
  gender: Gender
  dateOfBirth: string
  ethnicity: string
  nationalId: string
  phone: string | null
  parentPhone: string
}

/** Chuẩn hóa ngày `dd/mm/yyyy` (hoặc `d/m/yyyy`) → `YYYY-MM-DD`; không hợp lệ ⇒ null. */
export function parseVnDate(text: string): string | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim())
  if (!m) return null
  const key = `${m[3]}-${m[2]!.padStart(2, '0')}-${m[1]!.padStart(2, '0')}`
  return isDayKey(key) ? key : null
}
