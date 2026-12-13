import { z } from 'zod'
import type { Capabilities } from './permissions'

/** Nhập Excel theo màn (D-90): mỗi loại một file mẫu, một quyền. */
export const IMPORT_KINDS = [
  'classes',
  'targets',
  'criteria',
  'redFlags',
  'disciplineTeachers',
  'studentProfiles',
  'staffMembers'
] as const
export type ImportKind = (typeof IMPORT_KINDS)[number]
export const importKindSchema = z.enum(IMPORT_KINDS)

/** Tối đa số dòng dữ liệu trong một file nhập. */
export const IMPORT_MAX_ROWS = 2000

/** Quyền cần có để nhập từng loại (API kiểm lại trong handler). */
export const IMPORT_KIND_CAP: Record<ImportKind, keyof Capabilities> = {
  classes: 'manageOrg',
  targets: 'manageCriteria',
  criteria: 'manageCriteria',
  redFlags: 'manageRedFlags',
  disciplineTeachers: 'manageDisciplineTeachers',
  /** GVCN lớp đó hoặc Quản lý — API kiểm lại theo `classId`. */
  studentProfiles: 'viewStudentProfiles',
  staffMembers: 'manageStaffEvalConfig'
}

/** Tên màn (tiếng Việt) dùng trong thông báo "File không đúng mẫu màn X". */
export const IMPORT_KIND_LABEL: Record<ImportKind, string> = {
  classes: 'Lớp',
  targets: 'Đối tượng chấm',
  criteria: 'Tiêu chí',
  redFlags: 'Cờ đỏ',
  disciplineTeachers: 'Giáo viên nề nếp',
  studentProfiles: 'Hồ sơ học sinh',
  staffMembers: 'Nhân sự'
}

export type ImportRowIssue = { row: number; message: string }
export type ImportPreviewDto = {
  /** Số dòng dữ liệu (đã bỏ dòng trống). */
  total: number
  create: number
  update: number
  errors: ImportRowIssue[]
  warnings: ImportRowIssue[]
}
export type ImportCommitDto = { create: number; update: number }
