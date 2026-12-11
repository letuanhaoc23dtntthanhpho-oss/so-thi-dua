import { useState } from 'react'
import { Button, Space, Spin, Typography } from 'antd'
import { ArrowLeftOutlined } from '@ant-design/icons'
import { Link, Navigate, useParams } from 'react-router'
import { useScoringCategories } from '../../../api/scoring-config'
import { PageHeader } from '../../../layouts/PageHeader'
import { useAuth } from '../../../auth/AuthProvider'
import { QueryErrorResult } from '../../../components/QueryState'
import { CriteriaSheetButton } from './CriteriaSheet'
import { CriteriaTab } from './CriteriaTab'
import { KIND_LABEL } from './ContentListPage'
import { TargetsTab } from './TargetsTab'

export function ContentDetailPage() {
  const { me } = useAuth()
  if (!me) return null
  if (!me.capabilities.manageCriteria) return <Navigate to="/" replace />
  return <ContentDetailView />
}

function ContentDetailView() {
  const { id = '' } = useParams()
  const categories = useScoringCategories()
  const [tab, setTab] = useState<'targets' | 'criteria'>('targets')
  if (categories.error) {
    return <QueryErrorResult error={categories.error} onRetry={() => void categories.refetch()} />
  }
  if (!categories.data) return <Spin />
  const category = categories.data.find((c) => c.id === id)
  if (!category) return <Navigate to="/ne-nep/noi-dung" replace />

  const isCustom = category.targetKind === 'CUSTOM'
  const active = isCustom ? tab : 'criteria'
  const items = [
    ...(isCustom
      ? [
          {
            key: 'targets',
            label: <span data-guide="content.targets-tab">Đối tượng</span>,
            children: active === 'targets' ? <TargetsTab categoryId={category.id} /> : null
          }
        ]
      : []),
    {
      key: 'criteria',
      label: <span data-guide="content.criteria-tab">Tiêu chí</span>,
      children: active === 'criteria' ? <CriteriaTab categoryId={category.id} /> : null
    }
  ]

  return (
    <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
      <PageHeader
        tabs={{
          activeKey: active,
          onChange: (k) => setTab(k as 'targets' | 'criteria'),
          items: items.map((i) => ({ key: i.key, label: i.label }))
        }}
      >
        <Space wrap style={{ justifyContent: 'space-between', width: '100%' }}>
          <Space wrap>
            <Link to="/ne-nep/noi-dung">
              <Button icon={<ArrowLeftOutlined />}>Quay lại</Button>
            </Link>
            <Typography.Title level={4} style={{ margin: 0 }}>
              {category.name}
            </Typography.Title>
            <Typography.Text type="secondary">{KIND_LABEL[category.targetKind]}</Typography.Text>
          </Space>
          <CriteriaSheetButton categoryId={category.id} />
        </Space>
      </PageHeader>
      {items.find((i) => i.key === active)?.children}
    </Space>
  )
}
