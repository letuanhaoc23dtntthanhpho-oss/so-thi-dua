import {
  Alert,
  App,
  Button,
  Descriptions,
  Drawer,
  Grid,
  Image,
  Popconfirm,
  Space,
  Spin,
  Tag
} from 'antd'
import {
  APPEAL_BLOCK_LABEL,
  APPEAL_STATUS_LABEL,
  APPEAL_SUBMITTER_LABEL,
  EvaluationSource,
  appealPendingMessage,
  type ResultAppealDto,
  type ResultDetailDto
} from '@sotd/shared'
import { useScoreDetail, useWithdrawAppeal } from '../../../api/discipline'
import { useAuth } from '../../../auth/AuthProvider'
import { errorMessage } from '../../../lib/errors'
import { formatScore } from '../content/CriteriaSheet'
import { DetailsView } from '../scoring/drawer/DetailsEditor'
import { formatVnDateTime } from '../../../lib/format'

export interface ResultDrawerProps {
  id: string | null
  onClose: () => void
}

export function ResultDrawer({ id, onClose }: ResultDrawerProps) {
  const screens = Grid.useBreakpoint()
  const q = useScoreDetail(id)
  return (
    <Drawer
      open={id !== null}
      onClose={onClose}
      title="Chi tiết dòng điểm"
      size={screens.md ? 520 : '100%'}
      destroyOnHidden
    >
      {q.isLoading || !q.data ? (
        q.isError ? (
          <Alert type="error" message={errorMessage(q.error)} />
        ) : (
          <Spin />
        )
      ) : (
        <DetailBody key={q.data.id} detail={q.data} />
      )}
    </Drawer>
  )
}

function AppealBlock({
  appeal,
  maxScore,
  evidenceUrl
}: {
  appeal: ResultAppealDto
  maxScore: number
  evidenceUrl: string | null
}) {
  const { message } = App.useApp()
  const withdraw = useWithdrawAppeal()
  const submitter =
    APPEAL_SUBMITTER_LABEL[appeal.submitterKind] +
    (appeal.submitterName !== null ? ` — ${appeal.submitterName}` : '')
  return (
    <Space direction="vertical" size={8} style={{ width: '100%' }}>
      <strong>Đề nghị xem lại</strong>
      <div>
        <div>{`Trạng thái: ${APPEAL_STATUS_LABEL[appeal.status]}`}</div>
        <div>{`Người gửi: ${submitter}`}</div>
        <div>{`Gửi lúc ${formatVnDateTime(appeal.createdAt)}`}</div>
        <div>{`Lý do: ${appeal.reason}`}</div>
        {appeal.status === 'ACCEPTED' && appeal.newScore !== null && (
          <div>{`Điểm mới: ${formatScore(appeal.newScore)}/${formatScore(maxScore)}`}</div>
        )}
        {appeal.resolutionNote && <div>{`Ghi chú xử lý: ${appeal.resolutionNote}`}</div>}
        {appeal.resolvedByName && <div>{`Người xử lý: ${appeal.resolvedByName}`}</div>}
      </div>
      {evidenceUrl && (
        <Image
          src={evidenceUrl}
          width={96}
          height={96}
          style={{ objectFit: 'cover' }}
          alt="Ảnh bằng chứng"
        />
      )}
      {appeal.canWithdraw && (
        <Popconfirm
          title="Rút đề nghị này? Có thể gửi lại trước khi hết tuần chấm."
          okText="Rút"
          cancelText="Hủy"
          onConfirm={() =>
            withdraw.mutate(appeal.id, {
              onSuccess: () => message.success('Đã rút đề nghị'),
              onError: (e) => message.error(errorMessage(e))
            })
          }
        >
          <Button loading={withdraw.isPending}>Rút đề nghị</Button>
        </Popconfirm>
      )}
    </Space>
  )
}

function DetailBody({ detail }: { detail: ResultDetailDto }) {
  const { me } = useAuth()
  const reminder = detail.source === EvaluationSource.REMINDER
  const blockText =
    me?.capabilities.submitAppeals && !detail.canAppeal && detail.appealBlock !== null
      ? detail.appealBlock === 'pending' && detail.appeal
        ? appealPendingMessage(detail.appeal.submitterKind, new Date(detail.appeal.createdAt))
        : APPEAL_BLOCK_LABEL[detail.appealBlock]
      : null
  return (
    <Space direction="vertical" size={16} style={{ width: '100%' }}>
      {detail.photoUrls.length > 0 && (
        <Image.PreviewGroup>
          <Space wrap>
            {detail.photoUrls.map((u, i) => (
              <Image
                key={u}
                src={u}
                width={96}
                height={96}
                style={{ objectFit: 'cover' }}
                alt={`Ảnh ${i + 1}`}
              />
            ))}
          </Space>
        </Image.PreviewGroup>
      )}
      <Descriptions
        column={1}
        size="small"
        items={[
          { key: 'cat', label: 'Nội dung', children: detail.categoryName },
          { key: 'o', label: 'Đối tượng', children: detail.targetName },
          {
            key: 'c',
            label: 'Tiêu chí',
            children: reminder ? <Tag color="orange">Nhắc nhở</Tag> : detail.criterionName
          },
          ...(reminder
            ? []
            : [
                {
                  key: 's',
                  label: 'Điểm',
                  children: `${formatScore(detail.score)}/${formatScore(detail.maxScore)} (trừ ${formatScore(detail.deduction)})`
                },
                { key: 'd', label: 'Chi tiết', children: <DetailsView details={detail.details} /> }
              ]),
          { key: 'n', label: 'Ghi chú', children: detail.note ?? '—' },
          ...(detail.scorerName !== null
            ? [{ key: 'p', label: 'Người chấm', children: detail.scorerName }]
            : [])
        ]}
      />
      {detail.appeal && (
        <AppealBlock
          appeal={detail.appeal}
          maxScore={detail.maxScore}
          evidenceUrl={detail.evidenceUrl}
        />
      )}
      {blockText && <Alert type="info" showIcon message={blockText} />}
    </Space>
  )
}
