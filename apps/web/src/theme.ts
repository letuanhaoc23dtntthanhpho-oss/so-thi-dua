import type { ThemeConfig } from 'antd'

export const appTheme: ThemeConfig = {
  token: {
    colorPrimary: '#0369a1',
    // Tương phản WCAG AA (>= 4.5:1) cho chữ phụ, gợi ý, báo lỗi (axe color-contrast)
    colorTextDescription: 'rgba(0,0,0,0.65)',
    colorTextPlaceholder: 'rgba(0,0,0,0.6)',
    colorLink: '#0958d9',
    colorLinkHover: '#003eb3',
    colorError: '#cf1322',
    colorSuccess: '#237804'
  },
  components: {
    // Chữ mục menu đang chọn nằm trên nền xanh nhạt: dùng xanh đậm hơn để đủ tương phản 4.5:1.
    Menu: { itemSelectedColor: '#0c4a6e', horizontalItemSelectedColor: '#0c4a6e' }
  }
}
