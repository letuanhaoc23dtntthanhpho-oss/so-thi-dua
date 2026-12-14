import { useState } from 'react'
import { App as AntdApp, Button, Input, Modal, Select, Space, Typography } from 'antd'
import { SettingOutlined } from '@ant-design/icons'
import {
  STAFF_EVAL_RANKS,
  STAFF_EVAL_RANK_LABEL,
  isYearPeriod,
  type PeriodSettingDto
} from '@sotd/shared'
import { useSavePeriod } from '../../api/staff-eval-summary'
import { errorMessage } from '../../lib/errors'

type Draft = Partial<PeriodSettingDto>

/** Nút "Chỉnh chỉ tiêu": mở hộp chỉnh 20% hoặc 25% (kèm căn cứ) và mức của nhà trường (kỳ năm). Chỉ Hiệu trưởng. */
export function PeriodSettingCard({
  period,
  setting
}: {
  period: string
  setting: PeriodSettingDto
}) {
  const { message } = AntdApp.useApp()
  const save = useSavePeriod()
  const [open, setOpen] = useState(false)
  const [draft, setDraft] = useState<Draft>({})
  const value: PeriodSettingDto = { ...setting, ...draft }
  const dirty = Object.keys(draft).length > 0
  const year = isYearPeriod(period)

  const close = () => {
    setOpen(false)
    setDraft({})
  }

  const onSave = async () => {
    const note = (value.quotaNote ?? '').trim()
    if (value.quotaPct === 25 && note === '') {
      void message.error('Chỉ tiêu 25% cần ghi căn cứ được cấp có thẩm quyền đồng ý')
      return
    }
    try {
      await save.mutateAsync({
        period,
        quotaPct: value.quotaPct,
        quotaNote: value.quotaPct === 25 ? note : null,
        schoolRank: year ? value.schoolRank : null
      })
      close()
      void message.success('Đã lưu')
    } catch (e) {
      void message.error(errorMessage(e))
    }
  }

  return (
    <>
      <Button icon={<SettingOutlined />} onClick={() => setOpen(true)}>
        Chỉnh chỉ tiêu
      </Button>
      <Modal
        open={open}
        title="Chỉ tiêu của kỳ này"
        okText="Lưu chỉ tiêu"
        cancelText="Hủy"
        okButtonProps={{ disabled: !dirty }}
        confirmLoading={save.isPending}
        onCancel={close}
        onOk={() => void onSave()}
        destroyOnHidden
      >
        <Space direction="vertical" size={12} style={{ width: '100%' }}>
          <div>
            <label htmlFor="quota-pct">Tỷ lệ xuất sắc tối đa</label>
            <br />
            <Select
              id="quota-pct"
              style={{ width: '100%' }}
              value={value.quotaPct}
              options={[
                { value: 20, label: '20% (theo quy định)' },
                { value: 25, label: '25% (được cho phép)' }
              ]}
              onChange={(v) => setDraft((d) => ({ ...d, quotaPct: v }))}
            />
          </div>
          {value.quotaPct === 25 && (
            <div>
              <label htmlFor="quota-note">Căn cứ cho phép 25%</label>
              <Input
                id="quota-note"
                maxLength={500}
                value={value.quotaNote ?? ''}
                onChange={(e) => setDraft((d) => ({ ...d, quotaNote: e.target.value }))}
              />
            </div>
          )}
          {year && (
            <div>
              <label htmlFor="school-rank">Mức xếp loại của nhà trường</label>
              <br />
              <Select
                id="school-rank"
                allowClear
                style={{ width: '100%' }}
                placeholder="Chưa xếp loại"
                value={value.schoolRank ?? undefined}
                options={STAFF_EVAL_RANKS.map((r) => ({
                  value: r,
                  label: STAFF_EVAL_RANK_LABEL[r]
                }))}
                onChange={(v) => setDraft((d) => ({ ...d, schoolRank: v ?? null }))}
              />
              <Typography.Text type="secondary">
                Hiệu trưởng không tự xếp loại cao hơn mức này; các cán bộ khác không bị giới hạn.
              </Typography.Text>
            </div>
          )}
        </Space>
      </Modal>
    </>
  )
}
