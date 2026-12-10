import { describe, expect, it } from 'vitest'
import {
  ANNOUNCEMENT_RETENTION_MONTHS,
  PRIORITY_LABEL,
  announcementCreateSchema,
  announcementListQuerySchema,
  announcementRetentionCutoff,
  announcementUpdateSchema
} from '../src/schemas/announcements'

describe('announcementCreateSchema', () => {
  it('trim và giá trị mặc định', () => {
    expect(announcementCreateSchema.parse({ title: ' Nghỉ lễ ', body: 'Nội dung' })).toEqual({
      title: 'Nghỉ lễ',
      body: 'Nội dung',
      priority: 'NORMAL',
      pinned: false,
      classId: null
    })
  })
  it('từ chối dữ liệu sai', () => {
    expect(announcementCreateSchema.safeParse({ title: 'x'.repeat(201), body: 'a' }).success).toBe(
      false
    )
    expect(
      announcementCreateSchema.safeParse({ title: ' ', body: 'a' }).error?.issues[0]?.message
    ).toBe('Vui lòng nhập tiêu đề')
    expect(
      announcementCreateSchema.safeParse({ title: 'a', body: '' }).error?.issues[0]?.message
    ).toBe('Vui lòng nhập nội dung')
    expect(announcementCreateSchema.safeParse({ title: 'a', body: 'x'.repeat(5001) }).success).toBe(
      false
    )
    expect(
      announcementCreateSchema.safeParse({ title: 'a', body: 'b', priority: 'MAX' }).success
    ).toBe(false)
    expect(
      announcementCreateSchema.safeParse({ title: 'a', body: 'b', classId: 'x' }).success
    ).toBe(false)
  })
})

describe('announcementUpdateSchema', () => {
  it('cần ít nhất một trường', () => {
    expect(announcementUpdateSchema.safeParse({}).error?.issues[0]?.message).toBe(
      'Không có gì để cập nhật'
    )
  })
  it('không thêm giá trị mặc định', () => {
    const r = announcementUpdateSchema.parse({ pinned: true })
    expect(r).toEqual({ pinned: true })
    expect('priority' in r).toBe(false)
    expect(announcementUpdateSchema.parse({ classId: null })).toEqual({ classId: null })
  })
})

describe('announcementListQuerySchema', () => {
  it('mặc định', () => {
    expect(announcementListQuerySchema.parse({})).toEqual({ page: 1, pageSize: 15 })
    expect(announcementListQuerySchema.safeParse({ pageSize: '101' }).success).toBe(false)
  })
})

describe('lưu giữ 3 tháng', () => {
  it('hằng số và nhãn', () => {
    expect(ANNOUNCEMENT_RETENTION_MONTHS).toBe(3)
    expect(PRIORITY_LABEL.URGENT).toBe('Khẩn')
    expect(PRIORITY_LABEL.NORMAL).toBe('Bình thường')
  })
  it('mốc cắt 00:00 VN', () => {
    expect(announcementRetentionCutoff(new Date('2026-12-09T02:00:00Z')).toISOString()).toBe(
      '2026-09-08T17:00:00.000Z'
    )
    expect(announcementRetentionCutoff(new Date('2026-05-31T05:00:00Z')).toISOString()).toBe(
      '2026-02-27T17:00:00.000Z'
    )
    expect(announcementRetentionCutoff(new Date('2026-12-31T18:00:00Z')).toISOString()).toBe(
      '2026-09-30T17:00:00.000Z'
    )
  })
})

describe('tệp đính kèm thông báo', () => {
  it('đuôi hợp lệ không phân biệt hoa thường; lạ ⇒ null', async () => {
    const { announcementFileExt, isAnnouncementPreviewable } =
      await import('../src/schemas/announcements')
    expect(announcementFileExt('Bao Cao.DOCX')).toBe('docx')
    expect(announcementFileExt('a.exe')).toBeNull()
    expect(announcementFileExt('a.zip')).toBeNull()
    expect(announcementFileExt('noext')).toBeNull()
    expect(isAnnouncementPreviewable('application/pdf')).toBe(true)
    expect(isAnnouncementPreviewable('application/msword')).toBe(false)
  })
})
