import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findTarget, isTextEntry, waitForTarget } from '../../src/assistant/find-target'

function mount(html: string): HTMLElement {
  const root = document.createElement('div')
  root.innerHTML = html
  document.body.appendChild(root)
  return root
}

afterEach(() => {
  document.body.innerHTML = ''
  vi.useRealTimers()
})

describe('findTarget', () => {
  it('trả null khi không có phần tử', () => {
    expect(findTarget('nav.scoring')).toBeNull()
  })

  it('bỏ phần tử ẩn, chọn cái đang hiển thị (menu máy tính và thanh dưới điện thoại)', () => {
    mount(`
      <div style="display:none"><a id="desktop" data-guide="nav.scoring">Chấm điểm</a></div>
      <div><a id="mobile" data-guide="nav.scoring">Chấm điểm</a></div>`)
    expect(findTarget('nav.scoring')?.id).toBe('mobile')
  })

  it('bỏ phần tử có tổ tiên hidden hoặc visibility:hidden', () => {
    mount(`
      <div hidden><a id="a" data-guide="nav.scoring">x</a></div>
      <div style="visibility:hidden"><a id="b" data-guide="nav.scoring">x</a></div>`)
    expect(findTarget('nav.scoring')).toBeNull()
  })

  it('chọn theo text: không phân biệt hoa thường, dấu và khoảng trắng thừa', () => {
    mount(`
      <button data-guide="scoring.target">Phòng   102</button>
      <button id="want" data-guide="scoring.target">  PHÒNG 101 </button>`)
    expect(findTarget('scoring.target', '101')?.id).toBe('want')
    expect(findTarget('scoring.target', 'phong 101')?.id).toBe('want')
    expect(findTarget('scoring.target', '999')).toBeNull()
  })

  it('text khớp theo token: "101" không khớp "1010" hay "A101" nhưng khớp ô liền kề', () => {
    mount(`
      <button data-guide="scoring.target">Phòng 1010</button>
      <button data-guide="scoring.target">Lớp A101</button>
      <table><tbody><tr><td>Nguyễn Văn A</td><td>101</td><td><button id="row" data-guide="scoring.target"></button></td></tr></tbody></table>`)
    expect(findTarget('scoring.target', '101')?.id).toBe('row')
    expect(findTarget('scoring.target', '1010')?.textContent).toContain('Phòng 1010')
    expect(findTarget('scoring.target', 'phòng 10')).toBeNull()
    expect(findTarget('scoring.target', 'Văn A')?.id).toBe('row')
  })

  it('text khớp theo hàng chứa phần tử (nút biểu tượng không có chữ)', () => {
    mount(`
      <table><tbody>
        <tr><td>Nguyễn Văn A</td><td><button data-guide="manage.lock"></button></td></tr>
        <tr><td>Trần Thị B</td><td><button id="want" data-guide="manage.lock"></button></td></tr>
      </tbody></table>`)
    expect(findTarget('manage.lock', 'trần thị')?.id).toBe('want')
  })

  it('text khớp aria-label', () => {
    mount(`<button id="want" data-guide="manage.lock" aria-label="Khóa Nguyễn Văn A"></button>`)
    expect(findTarget('manage.lock', 'nguyen van a')?.id).toBe('want')
  })
})

describe('isTextEntry', () => {
  it('nhận ô nhập liệu và phần tử chứa ô nhập liệu; không nhận nút/checkbox', () => {
    const root = mount(`
      <input id="i" /><div id="w"><input /></div><textarea id="t"></textarea>
      <div id="s" class="ant-select"></div>
      <input id="c" type="checkbox" /><button id="b">x</button>`)
    const q = (id: string) => root.querySelector<HTMLElement>(`#${id}`)!
    expect(isTextEntry(q('i'))).toBe(true)
    expect(isTextEntry(q('w'))).toBe(true)
    expect(isTextEntry(q('t'))).toBe(true)
    expect(isTextEntry(q('s'))).toBe(true)
    expect(isTextEntry(q('c'))).toBe(false)
    expect(isTextEntry(q('b'))).toBe(false)
  })
})

describe('waitForTarget', () => {
  beforeEach(() => vi.useFakeTimers())

  it('có sẵn thì trả ngay', async () => {
    mount(`<a id="x" data-guide="nav.scoring">x</a>`)
    await expect(waitForTarget('nav.scoring')).resolves.toBe(document.getElementById('x'))
  })

  it('đợi phần tử xuất hiện muộn', async () => {
    const p = waitForTarget('nav.scoring', undefined, 8000)
    await vi.advanceTimersByTimeAsync(1000)
    mount(`<a id="late" data-guide="nav.scoring">x</a>`)
    await vi.advanceTimersByTimeAsync(300)
    await expect(p).resolves.toBe(document.getElementById('late'))
  })

  it('hết thời gian → null', async () => {
    const p = waitForTarget('nav.scoring', undefined, 8000)
    await vi.advanceTimersByTimeAsync(8001)
    await expect(p).resolves.toBeNull()
  })

  it('hủy bằng AbortSignal → null', async () => {
    const ac = new AbortController()
    const p = waitForTarget('nav.scoring', undefined, 8000, ac.signal)
    ac.abort()
    await expect(p).resolves.toBeNull()
  })
})
