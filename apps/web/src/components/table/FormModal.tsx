import { useState, type ReactNode } from 'react'
import { App as AntdApp, Button, Drawer, Form, Grid, Modal } from 'antd'
import type { FormProps } from 'antd'
import { errorMessage } from '../../lib/errors'

export interface FormModalProps<V extends object> {
  open: boolean
  title: string
  initialValues?: Partial<V>
  onCancel(): void
  onSubmit(values: V): Promise<void>
  children: ReactNode
  okText?: string
  width?: number
}

function fieldErrorsOf(e: unknown): Record<string, string[]> | null {
  const details = (e as { details?: unknown } | null)?.details
  const fe = (details as { fieldErrors?: unknown } | null | undefined)?.fieldErrors
  if (!fe || typeof fe !== 'object') return null
  const out: Record<string, string[]> = {}
  for (const [k, v] of Object.entries(fe)) {
    const list = (Array.isArray(v) ? v : [v]).filter((s): s is string => typeof s === 'string')
    if (list.length > 0) out[k] = list
  }
  return Object.keys(out).length > 0 ? out : null
}

/** Form Thêm/Sửa: Modal từ md trở lên, Drawer toàn màn hình từ dưới lên trên điện thoại. */
export function FormModal<V extends object>({
  open,
  title,
  initialValues,
  onCancel,
  onSubmit,
  children,
  okText = 'Lưu',
  width = 640
}: FormModalProps<V>) {
  const { message } = AntdApp.useApp()
  const screens = Grid.useBreakpoint()
  const [form] = Form.useForm<V>()
  const [submitting, setSubmitting] = useState(false)

  const finish: FormProps<V>['onFinish'] = async (values) => {
    setSubmitting(true)
    try {
      await onSubmit(values)
    } catch (e) {
      const fe = fieldErrorsOf(e)
      if (fe) {
        form.setFields(Object.entries(fe).map(([name, errors]) => ({ name, errors })) as never)
      } else {
        void message.error(errorMessage(e))
      }
    } finally {
      setSubmitting(false)
    }
  }

  const body = (
    <Form<V>
      form={form}
      layout="vertical"
      preserve={false}
      initialValues={initialValues as never}
      onFinish={finish}
    >
      {children}
    </Form>
  )

  if (!screens.md) {
    return (
      <Drawer
        open={open}
        title={title}
        placement="bottom"
        size="100%"
        destroyOnHidden
        onClose={onCancel}
        footer={
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
            <Button onClick={onCancel}>Hủy</Button>
            <Button type="primary" loading={submitting} onClick={() => form.submit()}>
              {okText}
            </Button>
          </div>
        }
      >
        {body}
      </Drawer>
    )
  }

  return (
    <Modal
      open={open}
      title={title}
      width={width}
      destroyOnHidden
      okText={okText}
      cancelText="Hủy"
      confirmLoading={submitting}
      onCancel={onCancel}
      onOk={() => form.submit()}
    >
      {body}
    </Modal>
  )
}
