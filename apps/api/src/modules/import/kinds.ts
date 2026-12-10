import type { ImportKind } from '@sotd/shared'

export type ImportColumn = { header: string; required: boolean; note: string }
export type ImportKindDef = {
  /** Phần tên file mẫu: `mau-nhap-<slug>.xlsx`. */
  slug: string
  columns: ImportColumn[]
}

const col = (header: string, required: boolean, note: string): ImportColumn => ({
  header,
  required,
  note
})

const EMAIL_TEACHER = 'Email đăng nhập của giáo viên đang hoạt động.'

/** Cột (đúng thứ tự), tên file mẫu và hướng dẫn cho từng loại nhập. Quyền: `IMPORT_KIND_CAP` (shared). */
export const IMPORT_KIND_DEFS: Record<ImportKind, ImportKindDef> = {
  classes: {
    slug: 'lop',
    columns: [
      col('Tên lớp', true, 'Tối đa 50 ký tự. Trùng tên lớp đã có thì cập nhật GVCN.'),
      col('Email GVCN', false, `${EMAIL_TEACHER} Để trống thì giữ nguyên GVCN hiện tại.`)
    ]
  },
  departments: {
    slug: 'to',
    columns: [
      col('Tên tổ', true, 'Tối đa 100 ký tự. Nhiều dòng cùng tên tổ là nhiều thành viên.'),
      col('Email thành viên', false, `${EMAIL_TEACHER} Mỗi giáo viên chỉ thuộc một Tổ.`),
      col('Tổ trưởng (x)', false, 'Ghi x ở dòng của Tổ trưởng (mỗi Tổ tối đa một người).')
    ]
  },
  members: {
    slug: 'thanh-vien',
    columns: [col('Email giáo viên', true, `${EMAIL_TEACHER} Được thêm vào Tổ của bạn.`)]
  },
  rooms: {
    slug: 'phong',
    columns: [
      col('Tên phòng', true, 'Tối đa 100 ký tự. Trùng tên phòng đã có thì cập nhật.'),
      col('Loại', false, '"Kí túc" hoặc "Chức năng". Để trống là Kí túc.'),
      col('Lớp phụ trách', false, 'Tên lớp đã có trong hệ thống.'),
      col('Chấm điểm (x)', false, 'x hoặc Có: có chấm; Không: không chấm. Để trống là có chấm.')
    ]
  },
  areas: {
    slug: 'khu-vuc',
    columns: [
      col('Tên khu vực', true, 'Tối đa 100 ký tự. Trùng tên khu vực đã có thì cập nhật.'),
      col('Lớp phụ trách', false, 'Tên lớp đã có trong hệ thống.')
    ]
  },
  criteria: {
    slug: 'tieu-chi',
    columns: [
      col('Mục chấm', true, '"Kí túc", "Khu vực" hoặc "Lớp học".'),
      col('Tên tiêu chí', true, 'Tối đa 100 ký tự. Trùng (mục, tên) đã có thì cập nhật điểm.'),
      col('Điểm tối đa', true, 'Bội số của 0.5, lớn hơn 0 và không quá 100.')
    ]
  },
  redFlags: {
    slug: 'co-do',
    columns: [col('Email học sinh', true, 'Email đăng nhập của học sinh đang hoạt động.')]
  },
  disciplineTeachers: {
    slug: 'gv-ne-nep',
    columns: [col('Email giáo viên', true, EMAIL_TEACHER)]
  }
}
