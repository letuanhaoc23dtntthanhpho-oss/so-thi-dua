/** Sắp theo tên theo thứ tự tiếng Việt, số học (6A < 10A). Không đổi mảng gốc. */
export function sortByNameNumeric<T extends { name: string }>(rows: T[]): T[] {
  return [...rows].sort((a, b) => a.name.localeCompare(b.name, 'vi', { numeric: true }))
}
