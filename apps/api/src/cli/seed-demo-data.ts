// Dữ liệu tĩnh cho dữ liệu mẫu trình diễn (tất định: cùng seed ⇒ cùng tên). D-102.

export const DEMO_SEED = 20261209
export const DEMO_EMAIL_DOMAIN = 'demo.local'

/** 7 lớp, mỗi khối một lớp: THCS khối 6–9, THPT khối 10–12 (thứ tự cũng là thứ tự GVCN gv01..gv07). D-107. */
export const DEMO_CLASSES = ['6A1', '7A1', '8A1', '9A1', '10A1', '11A1', '12A1'] as const

export const STUDENTS_PER_CLASS = 10

export function gradeOf(className: string): number {
  return Number.parseInt(className, 10)
}
export const isHighSchool = (className: string): boolean => gradeOf(className) >= 10

/**
 * 10 giáo viên (chỉ số 0..9 = gv01..gv10), mỗi người dạy 2 môn gần nhau theo cấp [THCS, THPT].
 * Thời khóa biểu xoay vòng theo (lớp + tiết) mod 10 nên cùng một tiết 7 lớp luôn khác giáo viên.
 */
export const TEACHER_SUBJECTS: Array<{ thcs: string[]; thpt: string[] }> = [
  { thcs: ['Toán', 'Tin học'], thpt: ['Toán', 'Tin học'] },
  { thcs: ['Ngữ văn', 'GDCD'], thpt: ['Ngữ văn', 'GDKT&PL'] },
  { thcs: ['Tiếng Anh', 'HĐTN'], thpt: ['Tiếng Anh', 'HĐTN'] },
  { thcs: ['KHTN', 'Công nghệ'], thpt: ['Vật lí', 'Hóa học'] },
  { thcs: ['KHTN', 'Công nghệ'], thpt: ['Hóa học', 'Sinh học'] },
  { thcs: ['Lịch sử và Địa lí', 'GDCD'], thpt: ['Lịch sử', 'Địa lí'] },
  { thcs: ['Toán', 'Tin học'], thpt: ['Toán', 'Tin học'] },
  { thcs: ['Ngữ văn', 'HĐTN'], thpt: ['Ngữ văn', 'HĐTN'] },
  { thcs: ['GDTC', 'Nghệ thuật'], thpt: ['GDTC', 'GDQP-AN'] },
  { thcs: ['Tiếng Anh', 'Nghệ thuật'], thpt: ['Tiếng Anh', 'GDKT&PL'] }
]

/** Buổi chiều: ngày (2..7) → số tiết, theo cấp. */
export const AFTERNOON_PERIODS = {
  THCS: { 3: 3, 5: 2 },
  THPT: { 2: 2, 4: 3, 6: 2 }
} as Record<'THCS' | 'THPT', Record<number, number>>
export const AREA_NAMES = [
  'Sân trường phía trước',
  'Sân bóng',
  'Sân sau',
  'Nhà ăn',
  'Cổng trường',
  'Hành lang khu A',
  'Hành lang khu B'
]

export const LEAVE_REASONS = [
  'Về nhà có việc gia đình',
  'Đi khám bệnh theo lịch hẹn',
  'Gia đình có giỗ, cần về dự',
  'Đi khám răng',
  'Về lấy giấy tờ cá nhân'
]

export const ANNOUNCEMENTS = {
  flag: {
    title: 'Lịch sinh hoạt toàn trường',
    body: 'Chào cờ và sinh hoạt dưới cờ vào sáng Thứ Hai hằng tuần, các lớp tập trung đúng giờ.'
  },
  hygiene: {
    title: 'Kiểm tra vệ sinh đột xuất',
    body: 'Nhà trường sẽ kiểm tra vệ sinh khu kí túc xá và khu vực được phân công trong tuần này.'
  },
  exam: {
    title: 'Kế hoạch kiểm tra cuối học kì I',
    body: 'Học sinh các khối ôn tập theo hướng dẫn của giáo viên bộ môn; lịch chi tiết dán tại bảng tin.'
  },
  class10: { title: 'Họp lớp 10A1', body: 'Họp lớp lúc 19:30 tối Thứ Sáu tại phòng học.' },
  class6: {
    title: 'Lao động vệ sinh lớp 6A1',
    body: 'Cả lớp tập trung tổng vệ sinh khu vực lúc 16:30 chiều mai.'
  }
}

/** PRNG tất định (mulberry32). */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// --- Họ tên: Kinh + dân tộc thiểu số phổ biến ở Quảng Ninh (Dao, Tày, Sán Dìu, Hoa); dân tộc khớp họ.
const FAMILY_GROUPS: Array<{ ethnicity: string; weight: number; families: string[] }> = [
  {
    ethnicity: 'Kinh',
    weight: 4,
    families: [
      'Nguyễn',
      'Trần',
      'Lê',
      'Phạm',
      'Vũ',
      'Đỗ',
      'Bùi',
      'Phan',
      'Ngô',
      'Dương',
      'Đinh',
      'Mai'
    ]
  },
  { ethnicity: 'Dao', weight: 2, families: ['Bàn', 'Triệu', 'Lý', 'Phàn', 'Tẩn', 'Đặng'] },
  {
    ethnicity: 'Tày',
    weight: 2,
    families: ['Nông', 'Hoàng', 'Lương', 'Vi', 'Ma', 'Hà', 'Phùng']
  },
  {
    ethnicity: 'Sán Dìu',
    weight: 2,
    families: ['Lục', 'Voòng', 'Ninh', 'Trịnh', 'Lâm', 'Diệp']
  },
  { ethnicity: 'Hoa', weight: 1, families: ['Liêu', 'Chu'] }
]
const FAMILIES: Array<[family: string, weight: number]> = FAMILY_GROUPS.flatMap((g) =>
  g.families.map((f): [string, number] => [f, g.weight])
)

/** Dân tộc theo họ (phần đầu của họ tên); họ lạ ⇒ Kinh. */
export function ethnicityOfName(fullName: string): string {
  const family = fullName.split(' ')[0] ?? ''
  return FAMILY_GROUPS.find((g) => g.families.includes(family))?.ethnicity ?? 'Kinh'
}
const MALE_MIDDLE = ['Văn', 'Đức', 'Quốc', 'Minh', 'Hữu', 'Gia', 'Tiến', 'Xuân', 'Thành', 'Anh']
const FEMALE_MIDDLE = [
  'Thị',
  'Ngọc',
  'Thu',
  'Phương',
  'Bảo',
  'Hồng',
  'Khánh',
  'Mai',
  'Diệu',
  'Thanh'
]
const MALE_GIVEN = [
  'An',
  'Bảo',
  'Cường',
  'Dũng',
  'Đạt',
  'Hải',
  'Hiếu',
  'Hoàng',
  'Hùng',
  'Huy',
  'Khang',
  'Khôi',
  'Kiên',
  'Lâm',
  'Long',
  'Minh',
  'Nam',
  'Nghĩa',
  'Phong',
  'Phúc',
  'Quân',
  'Sơn',
  'Thắng',
  'Tuấn',
  'Trung',
  'Việt',
  'Vinh',
  'Tài',
  'Đức',
  'Khánh'
]
const FEMALE_GIVEN = [
  'An',
  'Anh',
  'Chi',
  'Dung',
  'Giang',
  'Hà',
  'Hạnh',
  'Hoa',
  'Hương',
  'Lan',
  'Linh',
  'Loan',
  'Mai',
  'My',
  'Ngân',
  'Nhung',
  'Phương',
  'Quỳnh',
  'Thảo',
  'Thủy',
  'Trang',
  'Trinh',
  'Vân',
  'Yến',
  'Ngọc',
  'Thu',
  'Hiền',
  'Diệp'
]

export type Gender = 'M' | 'F'

function pickFamily(rand: () => number): string {
  const total = FAMILIES.reduce((s, [, w]) => s + w, 0)
  let r = rand() * total
  for (const [f, w] of FAMILIES) {
    r -= w
    if (r < 0) return f
  }
  return FAMILIES[0]?.[0] as string
}
const pick = <T>(rand: () => number, a: readonly T[]): T => a[Math.floor(rand() * a.length)] as T

/** Họ tên Việt Nam không trùng trong `used`. */
export function demoFullName(rand: () => number, gender: Gender, used: Set<string>): string {
  for (let i = 0; ; i++) {
    const family = pickFamily(rand)
    const male = gender === 'M'
    const middle = pick(rand, male ? MALE_MIDDLE : FEMALE_MIDDLE)
    const given = pick(rand, male ? MALE_GIVEN : FEMALE_GIVEN)
    const name = `${family} ${middle} ${given}`
    if (!used.has(name) || i > 200) {
      used.add(name)
      return name
    }
  }
}
