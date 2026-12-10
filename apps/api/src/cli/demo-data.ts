// Dữ liệu dùng chung cho dữ liệu mẫu trình diễn (tất định: cùng seed ⇒ cùng tên).

export const DEMO_SEED = 20261209
export const DEMO_EMAIL_DOMAIN = 'demo.local'
export const DEMO_CLASSES = ['6A1', '7A1', '8A1', '9A1', '10A1', '10A2', '11A1', '12A1']

export const DEMO_FAMILY_NAMES = [
  'Lò',
  'Lường',
  'Hà',
  'Hoàng',
  'Triệu',
  'Đặng',
  'Bàn',
  'Lý',
  'Vi',
  'Nông',
  'Sầm',
  'Chu'
]

export const DEMO_GIVEN_NAMES = [
  'Văn An',
  'Thị Bình',
  'Văn Cường',
  'Thị Dung',
  'Văn Đạt',
  'Thị Giang',
  'Văn Hải',
  'Thị Hoa',
  'Văn Hùng',
  'Thị Lan',
  'Văn Long',
  'Thị Mai',
  'Văn Nam',
  'Thị Ngọc',
  'Văn Phúc',
  'Thị Quỳnh',
  'Văn Sơn',
  'Thị Thảo',
  'Văn Tuấn',
  'Thị Yến',
  'Minh Anh',
  'Gia Bảo'
]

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

export function demoFullName(rand: () => number): string {
  const family = DEMO_FAMILY_NAMES[Math.floor(rand() * DEMO_FAMILY_NAMES.length)] as string
  const given = DEMO_GIVEN_NAMES[Math.floor(rand() * DEMO_GIVEN_NAMES.length)] as string
  return `${family} ${given}`
}
