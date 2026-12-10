import { describe, expect, it } from 'vitest'
import { foldVi } from '../src/text'

describe('foldVi', () => {
  it('bỏ dấu, đ→d, chữ thường', () => {
    expect(foldVi(' Hội Trường ')).toBe('hoi truong')
    expect(foldVi('ĐẠI ĐỘI')).toBe('dai doi')
    expect(foldVi('Phòng P101').includes(foldVi('phong p1'))).toBe(true)
  })
})
