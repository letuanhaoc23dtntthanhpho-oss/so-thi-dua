/** Gấp chuỗi để so sánh tiếng Việt: bỏ dấu, `đ→d`, chữ thường, trim. */
export function foldVi(s: string): string {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().trim()
}
