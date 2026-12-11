import { useRef, useState } from 'react'
import { App, Button, Grid, Image, Spin } from 'antd'
import { CameraOutlined, CloseCircleFilled, PictureOutlined } from '@ant-design/icons'
import { compressImage } from '../lib/image'

export type PickedPhoto = { uid: string; base64: string; previewUrl: string }

export interface PhotoPickerProps {
  max: number
  value: PickedPhoto[]
  onChange: (v: PickedPhoto[]) => void
  disabled?: boolean
}

/** Chọn / chụp ảnh, nén sẵn thành base64 JPEG. Dùng cho Drawer chấm và sửa dòng. */
export function PhotoPicker({ max, value, onChange, disabled }: PhotoPickerProps) {
  const { message } = App.useApp()
  const screens = Grid.useBreakpoint()
  const inputRef = useRef<HTMLInputElement>(null)
  const cameraRef = useRef<HTMLInputElement>(null)
  const narrow = !screens.md
  const [busy, setBusy] = useState(false)

  async function onFiles(list: FileList | null) {
    const files = Array.from(list ?? [])
    if (inputRef.current) inputRef.current.value = ''
    if (cameraRef.current) cameraRef.current.value = ''
    if (files.length === 0) return
    const room = Math.max(0, max - value.length)
    if (files.length > room) message.warning(`Tối đa ${max} ảnh`)
    const take = files.slice(0, room)
    if (take.length === 0) return
    setBusy(true)
    try {
      const added: PickedPhoto[] = []
      for (const f of take) {
        const base64 = await compressImage(f)
        added.push({
          uid: crypto.randomUUID(),
          base64,
          previewUrl: `data:image/jpeg;base64,${base64}`
        })
      }
      onChange([...value, ...added])
    } catch {
      message.error('Không xử lý được ảnh, hãy thử ảnh khác')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple={max > 1}
        aria-label="Chọn ảnh"
        style={{ display: 'none' }}
        disabled={disabled || busy}
        onChange={(e) => void onFiles(e.target.files)}
      />
      {narrow && (
        <input
          ref={cameraRef}
          type="file"
          accept="image/*"
          multiple={max > 1}
          capture="environment"
          aria-label="Chụp ảnh bằng camera"
          style={{ display: 'none' }}
          disabled={disabled || busy}
          onChange={(e) => void onFiles(e.target.files)}
        />
      )}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center' }}>
        <Image.PreviewGroup>
          {value.map((p, i) => (
            <div key={p.uid} style={{ position: 'relative' }}>
              <Image
                src={p.previewUrl}
                width={72}
                height={72}
                style={{ objectFit: 'cover' }}
                alt={`Ảnh ${i + 1}`}
              />
              <Button
                type="text"
                size="small"
                aria-label={`Xóa ảnh ${i + 1}`}
                disabled={disabled}
                icon={<CloseCircleFilled />}
                style={{ position: 'absolute', top: -8, right: -8 }}
                onClick={() => onChange(value.filter((x) => x.uid !== p.uid))}
              />
            </div>
          ))}
        </Image.PreviewGroup>
        {busy && <Spin />}
        {value.length < max && narrow && (
          <>
            <Button
              icon={<CameraOutlined />}
              disabled={disabled || busy}
              onClick={() => cameraRef.current?.click()}
            >
              Chụp ảnh
            </Button>
            <Button
              icon={<PictureOutlined />}
              disabled={disabled || busy}
              onClick={() => inputRef.current?.click()}
            >
              Chọn ảnh từ máy
            </Button>
          </>
        )}
        {value.length < max && !narrow && (
          <Button
            icon={<PictureOutlined />}
            disabled={disabled || busy}
            onClick={() => inputRef.current?.click()}
          >
            Chọn ảnh
          </Button>
        )}
      </div>
    </div>
  )
}
