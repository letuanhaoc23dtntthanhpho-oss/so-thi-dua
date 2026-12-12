import { expect, it } from 'vitest'
import { teacherOptions } from '../../src/pages/academics/timetable/grid-edit'

const t = (id: string, fullName: string, email: string) => ({ id, fullName, email })

it('gợi ý GV: khớp đúng hệt tên trước, rồi đầu tên, rồi chứa', () => {
  const teachers = [
    t('1', 'Lê Hoa Mai', 'a@x.vn'),
    t('2', 'Hoa', 'b@x.vn'),
    t('3', 'Hoa Lan', 'c@x.vn')
  ]
  const labels = teacherOptions('Toán - hoa', teachers).map((o) => o.label)
  expect(labels).toEqual(['Hoa (b@x.vn)', 'Hoa Lan (c@x.vn)', 'Lê Hoa Mai (a@x.vn)'])
})
