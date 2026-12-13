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
  targets: {
    slug: 'doi-tuong-cham',
    columns: [
      col('Tên đối tượng', true, 'Tối đa 100 ký tự. Trùng tên đã có trong nội dung thì cập nhật.'),
      col('Lớp phụ trách', false, 'Tên lớp đã có trong hệ thống.'),
      col('Chấm (x)', false, 'x hoặc Có: có chấm; Không: không chấm. Để trống là có chấm.')
    ]
  },
  criteria: {
    slug: 'tieu-chi',
    columns: [
      col('Tiêu chí', true, 'Tối đa 200 ký tự. Nhiều dòng cùng tên tiêu chí là nhiều mức trừ.'),
      col('Điểm tối đa', true, 'Bội số của 0,25, lớn hơn 0 và không quá 100.'),
      col('Mã mức', false, 'Tối đa 10 ký tự, ví dụ V1.'),
      col('Nội dung vi phạm', false, 'Tối đa 500 ký tự.'),
      col('Điểm trừ', false, 'Bội số của 0,25, lớn hơn 0 và không quá 100.'),
      col('Đơn vị', false, 'Ví dụ: lỗi, người. Để trống nếu không có.')
    ]
  },
  redFlags: {
    slug: 'co-do',
    columns: [col('Email học sinh', true, 'Email đăng nhập của học sinh đang hoạt động.')]
  },
  disciplineTeachers: {
    slug: 'gv-ne-nep',
    columns: [col('Email giáo viên', true, EMAIL_TEACHER)]
  },
  studentProfiles: {
    slug: 'ho-so-hoc-sinh',
    columns: [
      col('Email học sinh', true, 'Email đăng nhập của học sinh đang hoạt động thuộc lớp đã chọn.'),
      col('Giới tính (Nam/Nữ)', true, 'Nam hoặc Nữ.'),
      col('Ngày sinh (dd/mm/yyyy)', true, 'Ví dụ 05/03/2012; tuổi từ 9 đến 22.'),
      col('Dân tộc', true, 'Một trong 54 dân tộc, ví dụ Kinh, Tày, Dao.'),
      col('Số CCCD', true, '12 chữ số, không trùng học sinh khác. Nên định dạng ô là Văn bản.'),
      col('SĐT học sinh', false, '10 chữ số, bắt đầu bằng 0. Có thể để trống.'),
      col('SĐT phụ huynh', true, '10 chữ số, bắt đầu bằng 0.')
    ]
  },
  staffMembers: {
    slug: 'nhan-su',
    columns: [
      col('Email', true, 'Email đăng nhập của người đang hoạt động, không phải học sinh.'),
      col('Tổ', false, 'Tên tổ đã có trong cấu hình Đánh giá. Để trống thì giữ nguyên.'),
      col('Vị trí', false, 'Tên vị trí việc làm đã có trong cấu hình. Để trống thì giữ nguyên.'),
      col(
        'Hợp đồng (x)',
        false,
        'x hoặc Có: nhân viên hợp đồng; Không: biên chế. Để trống thì giữ nguyên.'
      )
    ]
  }
}
