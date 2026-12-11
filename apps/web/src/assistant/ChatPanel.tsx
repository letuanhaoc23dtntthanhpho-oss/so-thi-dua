import { useEffect, useRef, useState } from 'react'
import { Alert, Button, Drawer, Grid, Input, Space, Typography } from 'antd'
import { DeleteOutlined, CloseOutlined, SendOutlined } from '@ant-design/icons'
import { ASSISTANT_MESSAGE_MAX, type GuideStep } from '@sotd/shared'
import { errorMessage } from '../lib/errors'
import { useAssistantChat } from './api'
import { loadChat, saveChat, type ChatMessage } from './chat-storage'
import { RobotAvatar } from './RobotAvatar'
import { suggestionsFor } from './suggestions'
import { tourStore } from './tour-store'

export const GREETING = 'Xin chào! Mình là trợ lý robot của Quảng Ninh Edu. Bạn cần mình giúp gì?'
export const GEMINI_NOTICE = 'Câu hỏi được gửi tới Google Gemini — đừng nhập thông tin cá nhân.'
const HISTORY_TURNS = 6

export interface ChatPanelProps {
  open: boolean
  onClose(): void
  pathname: string
  loggedIn: boolean
  /** Id người dùng (hoặc 'guest'): lịch sử chat chỉ thuộc về một chủ. */
  ownerId?: string
}

function Bubble({ role, children }: { role: 'user' | 'assistant'; children: React.ReactNode }) {
  const mine = role === 'user'
  return (
    <div style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start' }}>
      <div
        style={{
          maxWidth: '88%',
          padding: '8px 12px',
          borderRadius: 14,
          background: mine ? '#c8102e' : '#f5f5f5',
          color: mine ? '#fff' : 'inherit',
          whiteSpace: 'pre-wrap',
          overflowWrap: 'anywhere'
        }}
      >
        {children}
      </div>
    </div>
  )
}

function GuideCard({ steps, onStart }: { steps: GuideStep[]; onStart(): void }) {
  return (
    <div
      style={{
        border: '1px solid rgba(200,16,46,0.35)',
        borderRadius: 12,
        padding: 10,
        background: '#fff'
      }}
    >
      <Typography.Text strong>{`Lộ trình chỉ dẫn ${steps.length} bước`}</Typography.Text>
      <ol style={{ margin: '6px 0 8px', paddingInlineStart: 20 }}>
        {steps.map((s, i) => (
          <li key={i}>{s.title}</li>
        ))}
      </ol>
      <Button type="primary" size="small" onClick={onStart}>
        Bắt đầu
      </Button>
    </div>
  )
}

function Body({ onClose, pathname, loggedIn, ownerId }: Omit<ChatPanelProps, 'open'>) {
  const chat = useAssistantChat()
  const [messages, setMessages] = useState<ChatMessage[]>(() => loadChat(ownerId))
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    saveChat(messages, ownerId)
  }, [messages, ownerId])
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' })
  }, [messages, chat.isPending, error])

  function send(raw: string) {
    const message = raw.trim()
    if (!message || chat.isPending) return
    const history = messages
      .slice(-HISTORY_TURNS)
      .map((m) => ({ role: m.role, text: m.text.slice(0, 1000) }))
    setMessages((m) => [...m, { id: crypto.randomUUID(), role: 'user', text: message }])
    setText('')
    setError(null)
    chat.mutate(
      { message, history, page: pathname.slice(0, 200) },
      {
        onSuccess: (reply) =>
          setMessages((m) => [
            ...m,
            {
              id: crypto.randomUUID(),
              role: 'assistant',
              text: reply.answer,
              ...(reply.steps.length > 0 ? { steps: reply.steps } : {})
            }
          ]),
        onError: (e) => setError(errorMessage(e))
      }
    )
  }

  function clear() {
    setMessages([])
    setError(null)
    chat.reset()
  }

  function startTour(steps: GuideStep[]) {
    onClose()
    tourStore.start(steps)
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', minHeight: 0 }}>
      <div
        role="log"
        aria-live="polite"
        aria-label="Cuộc trò chuyện với trợ lý"
        style={{
          flex: 1,
          overflowY: 'auto',
          padding: 12,
          display: 'grid',
          gap: 8,
          alignContent: 'start'
        }}
      >
        <Bubble role="assistant">{GREETING}</Bubble>
        {messages.length === 0 && (
          <Space wrap size={[6, 6]} aria-label="Câu hỏi gợi ý">
            {suggestionsFor(pathname, loggedIn).map((s) => (
              <Button key={s} size="small" shape="round" onClick={() => send(s)}>
                {s}
              </Button>
            ))}
          </Space>
        )}
        {messages.map((m) => (
          <div key={m.id} style={{ display: 'grid', gap: 6 }}>
            <Bubble role={m.role}>{m.text}</Bubble>
            {m.steps && <GuideCard steps={m.steps} onStart={() => startTour(m.steps!)} />}
          </div>
        ))}
        {chat.isPending && <Bubble role="assistant">Đang suy nghĩ…</Bubble>}
        {error && <Alert type="warning" showIcon title={error} />}
        <div ref={endRef} />
      </div>
      <div style={{ padding: 12, borderTop: '1px solid rgba(5,5,5,0.08)' }}>
        <Space.Compact block>
          <Input.TextArea
            aria-label="Câu hỏi cho trợ lý"
            placeholder="Nhập câu hỏi…"
            autoSize={{ minRows: 1, maxRows: 3 }}
            maxLength={ASSISTANT_MESSAGE_MAX}
            value={text}
            onChange={(e) => setText(e.target.value)}
            onPressEnter={(e) => {
              if (!e.shiftKey) {
                e.preventDefault()
                send(text)
              }
            }}
          />
          <Button
            type="primary"
            icon={<SendOutlined />}
            aria-label="Gửi"
            loading={chat.isPending}
            disabled={text.trim() === ''}
            onClick={() => send(text)}
          />
        </Space.Compact>
        <Typography.Text type="secondary" style={{ fontSize: 12, display: 'block', marginTop: 6 }}>
          {GEMINI_NOTICE}
        </Typography.Text>
      </div>
      <Button
        type="text"
        size="small"
        icon={<DeleteOutlined />}
        onClick={clear}
        disabled={messages.length === 0 && !error}
        style={{ alignSelf: 'center', marginBottom: 6 }}
      >
        Xóa hội thoại
      </Button>
    </div>
  )
}

const TITLE = (
  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
    <RobotAvatar mode="talking" size={28} />
    Trợ lý Quảng Ninh Edu
  </span>
)

/** Khung chat: máy tính là thẻ nổi ~380px, điện thoại là tấm trượt từ dưới. */
export function ChatPanel(props: ChatPanelProps) {
  const screens = Grid.useBreakpoint()
  const { open, onClose } = props
  if (!screens.md) {
    return (
      <Drawer
        placement="bottom"
        title={TITLE}
        open={open}
        onClose={onClose}
        height="82%"
        styles={{ body: { padding: 0 } }}
      >
        <Body key={props.ownerId ?? 'guest'} {...props} />
      </Drawer>
    )
  }
  return (
    <div
      role="dialog"
      hidden={!open}
      aria-label="Trợ lý robot"
      style={{
        position: 'fixed',
        right: 16,
        bottom: 96,
        zIndex: 1100,
        width: 380,
        height: 'min(560px, calc(100dvh - 120px))',
        display: open ? 'flex' : 'none',
        flexDirection: 'column',
        background: '#fff',
        borderRadius: 14,
        boxShadow: '0 8px 32px rgba(0,0,0,0.22)',
        border: '1px solid rgba(200,16,46,0.25)',
        overflow: 'hidden'
      }}
    >
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '8px 12px',
          borderBottom: '1px solid rgba(5,5,5,0.08)',
          fontWeight: 600
        }}
      >
        {TITLE}
        <Button
          type="text"
          size="small"
          aria-label="Đóng"
          icon={<CloseOutlined />}
          onClick={onClose}
        />
      </div>
      <div style={{ flex: 1, minHeight: 0 }}>
        <Body {...props} />
      </div>
    </div>
  )
}
