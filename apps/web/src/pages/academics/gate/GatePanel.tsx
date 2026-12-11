import { useEffect, useState } from 'react'
import { Alert, App, Button, Empty, Grid, Input, Space, Spin, Typography } from 'antd'
import type { LeaveDto } from '@sotd/shared'
import { useGateList, useGateOut, useGateReturn, useGateUndo } from '../../../api/gate'
import { QueryErrorResult } from '../../../components/QueryState'
import { UndoBar, floatingBottom } from '../../../components/UndoBar'
import { useOnline } from '../../../lib/use-online'
import { errorMessage } from '../../../lib/errors'
import { AdHocDrawer } from './AdHocDrawer'
import { GateCard } from './GateCard'

interface UndoState {
  id: string
  step: 'out' | 'return'
  text: string
}

export function GatePanel() {
  const { message } = App.useApp()
  const online = useOnline()
  const mobile = !Grid.useBreakpoint().md
  const [input, setInput] = useState('')
  const [q, setQ] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setQ(input.trim()), 300)
    return () => clearTimeout(t)
  }, [input])
  const gate = useGateList(q)
  const out = useGateOut()
  const ret = useGateReturn()
  const undo = useGateUndo()
  const [busyId, setBusyId] = useState<string | null>(null)
  const [undoState, setUndoState] = useState<UndoState | null>(null)
  const [adHocOpen, setAdHocOpen] = useState(false)

  const fail = (e: unknown) =>
    void message.error(
      e instanceof Error && 'code' in e && e.code === 'network_error'
        ? 'Mất kết nối mạng, vui lòng bấm lại'
        : errorMessage(e)
    )

  const press = async (l: LeaveDto, step: 'out' | 'return') => {
    setBusyId(l.id)
    try {
      await (step === 'out' ? out : ret).mutateAsync(l.id)
      setUndoState({
        id: l.id,
        step,
        text: `Đã ghi "${step === 'out' ? 'Đã ra' : 'Đã về'}" cho ${l.student.fullName}`
      })
    } catch (e) {
      fail(e)
    } finally {
      setBusyId(null)
    }
  }

  const doUndo = async () => {
    if (!undoState) return
    const { id, step } = undoState
    try {
      await undo.mutateAsync({ id, step })
      void message.success('Đã hoàn tác')
    } catch (e) {
      fail(e)
    }
    setUndoState(null)
  }

  const outside = gate.data?.outside ?? []
  const groups: {
    title: string
    items: LeaveDto[]
    action: 'out' | 'return'
    emptyText: string
    always?: boolean
  }[] = [
    {
      title: 'Quá giờ chưa về',
      items: outside.filter((l) => l.state === 'OVERDUE'),
      action: 'return',
      emptyText: ''
    },
    {
      title: 'Đang ở ngoài',
      items: outside.filter((l) => l.state !== 'OVERDUE'),
      action: 'return',
      emptyText: 'Không có học sinh nào đang ở ngoài',
      always: true
    },
    {
      title: 'Được phép ra hôm nay',
      items: gate.data?.today ?? [],
      action: 'out',
      emptyText: 'Hôm nay chưa có học sinh nào được phép ra',
      always: true
    }
  ]
  const shown = groups.filter((g) => g.items.length > 0 || g.always)

  return (
    <div style={{ paddingBottom: 160 }}>
      <div
        style={{ position: 'sticky', top: 0, zIndex: 10, background: 'inherit', paddingBottom: 8 }}
      >
        {!online && (
          <Alert
            type="warning"
            showIcon
            title="Mất kết nối mạng"
            description="Thao tác chưa được ghi. Khi có mạng hãy bấm lại."
            style={{ marginBottom: 8 }}
          />
        )}
        <Input.Search
          aria-label="Tìm học sinh hoặc lớp"
          placeholder="Tìm học sinh hoặc lớp"
          size="large"
          allowClear
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
      </div>
      {gate.isLoading ? (
        <Spin style={{ display: 'block', margin: '32px auto' }} />
      ) : gate.isError ? (
        <QueryErrorResult error={gate.error} onRetry={() => void gate.refetch()} />
      ) : (
        shown.map((g) => (
          <section key={g.title} style={{ marginTop: 12 }}>
            <Typography.Title level={4}>{`${g.title} (${g.items.length})`}</Typography.Title>
            {g.items.length === 0 && <Empty description={g.emptyText} />}
            <Space orientation="vertical" size="middle" style={{ width: '100%' }}>
              {g.items.map((l) => (
                <GateCard
                  key={l.id}
                  leave={l}
                  action={g.action}
                  busy={busyId === l.id}
                  onAction={() => void press(l, g.action)}
                />
              ))}
            </Space>
          </section>
        ))
      )}
      <Button
        type="primary"
        danger
        size="large"
        data-guide="academics.adhoc"
        onClick={() => setAdHocOpen(true)}
        style={{
          position: 'fixed',
          right: 16,
          bottom: floatingBottom(mobile, undoState !== null),
          zIndex: 1000,
          minHeight: 48,
          fontSize: 16,
          boxShadow: '0 4px 12px rgba(0,0,0,0.25)'
        }}
      >
        Ra ngoài không có đơn
      </Button>
      <AdHocDrawer
        open={adHocOpen}
        onClose={() => setAdHocOpen(false)}
        onCreated={(l) =>
          setUndoState({
            id: l.id,
            step: 'out',
            text: `Đã ghi nhận ra ngoài cho ${l.student.fullName}`
          })
        }
      />
      {undoState && (
        <UndoBar
          key={`${undoState.id}-${undoState.step}-${undoState.text}`}
          count={1}
          message={undoState.text}
          onUndo={() => void doUndo()}
          onClose={() => setUndoState(null)}
        />
      )}
    </div>
  )
}
