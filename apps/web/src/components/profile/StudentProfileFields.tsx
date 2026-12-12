import { Col, DatePicker, Form, Input, Radio, Row, Select } from 'antd'
import { stripSpaces } from '../../lib/form-normalize'
import dayjs, { type Dayjs } from 'dayjs'
import {
  ETHNICITIES,
  GENDER_LABEL,
  NATIONAL_ID_RE,
  PHONE_RE,
  studentProfileSchema,
  type Gender,
  type StudentProfileDto,
  type StudentProfileInput
} from '@sotd/shared'

const DAY = 'YYYY-MM-DD'

export interface ProfileFormValues {
  gender?: Gender
  dateOfBirth?: Dayjs | null
  ethnicity?: string
  nationalId?: string
  phone?: string
  parentPhone?: string
}

export const profileFormValues = (p: StudentProfileDto): ProfileFormValues => ({
  gender: p.gender,
  dateOfBirth: dayjs(p.dateOfBirth, DAY),
  ethnicity: p.ethnicity,
  nationalId: p.nationalId,
  phone: p.phone ?? '',
  parentPhone: p.parentPhone
})

/** Kiểm tra bằng schema dùng chung; lỗi trả về theo tên trường phẳng. */
export function parseProfileForm(
  v: ProfileFormValues
):
  | { ok: true; data: StudentProfileInput }
  | { ok: false; errors: { name: keyof ProfileFormValues; message: string }[] } {
  const res = studentProfileSchema.safeParse({
    gender: v.gender,
    dateOfBirth: v.dateOfBirth ? v.dateOfBirth.format(DAY) : '',
    ethnicity: v.ethnicity ?? '',
    nationalId: stripSpaces(v.nationalId) ?? '',
    phone: stripSpaces(v.phone) ?? '',
    parentPhone: stripSpaces(v.parentPhone) ?? ''
  })
  if (res.success) return { ok: true, data: res.data }
  return {
    ok: false,
    errors: res.error.issues.map((i) => ({
      name: String(i.path[0]) as keyof ProfileFormValues,
      message: i.message
    }))
  }
}

/**
 * Các ô hồ sơ học sinh dùng cho Đăng ký và pop-up sửa hồ sơ.
 * `prefix` là đường dẫn tên trường (rỗng ⇒ trường phẳng).
 */
export function StudentProfileFields({ prefix = [] }: { prefix?: string[] }) {
  const n = (k: string) => [...prefix, k]
  return (
    <>
      <Form.Item
        label="Số CCCD / mã định danh"
        name={n('nationalId')}
        normalize={stripSpaces}
        rules={[
          { required: true, message: 'Vui lòng nhập số CCCD' },
          { pattern: NATIONAL_ID_RE, message: 'Số CCCD gồm đúng 12 chữ số' }
        ]}
      >
        <Input inputMode="numeric" maxLength={16} />
      </Form.Item>
      <Form.Item
        label="Ngày sinh"
        name={n('dateOfBirth')}
        rules={[{ required: true, message: 'Vui lòng chọn ngày sinh' }]}
      >
        <DatePicker
          aria-label="Ngày sinh"
          style={{ width: '100%' }}
          format="DD/MM/YYYY"
          placeholder="dd/mm/yyyy"
          inputReadOnly={false}
          disabledDate={(d) => d.isAfter(dayjs())}
        />
      </Form.Item>
      {/* Giới tính và Dân tộc chung một dòng. */}
      <Row gutter={12}>
        <Col span={12}>
          <Form.Item
            label="Giới tính"
            name={n('gender')}
            rules={[{ required: true, message: 'Vui lòng chọn giới tính' }]}
          >
            <Radio.Group
              options={(Object.keys(GENDER_LABEL) as Gender[]).map((g) => ({
                value: g,
                label: GENDER_LABEL[g]
              }))}
            />
          </Form.Item>
        </Col>
        <Col span={12}>
          <Form.Item
            label="Dân tộc"
            name={n('ethnicity')}
            rules={[{ required: true, message: 'Vui lòng chọn dân tộc' }]}
          >
            <Select
              aria-label="Dân tộc"
              showSearch
              optionFilterProp="label"
              placeholder="Chọn dân tộc"
              options={ETHNICITIES.map((e) => ({ value: e, label: e, title: e }))}
            />
          </Form.Item>
        </Col>
      </Row>
      <Form.Item
        label="SĐT cá nhân (không bắt buộc)"
        name={n('phone')}
        normalize={stripSpaces}
        rules={[{ pattern: PHONE_RE, message: 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0' }]}
      >
        <Input inputMode="tel" maxLength={14} />
      </Form.Item>
      <Form.Item
        label="SĐT phụ huynh"
        name={n('parentPhone')}
        normalize={stripSpaces}
        rules={[
          { required: true, message: 'Vui lòng nhập SĐT phụ huynh' },
          { pattern: PHONE_RE, message: 'Số điện thoại gồm 10 chữ số, bắt đầu bằng 0' }
        ]}
      >
        <Input inputMode="tel" maxLength={14} />
      </Form.Item>
    </>
  )
}
