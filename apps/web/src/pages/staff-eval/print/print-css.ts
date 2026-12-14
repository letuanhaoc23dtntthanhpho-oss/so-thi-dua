/**
 * CSS của trang in A4 (Mẫu 01, 02). Tên lớp có tiền tố `pp-` để không đụng giao diện chung.
 * Phiếu luôn nền trắng chữ đen, kể cả khi app ở chế độ tối; mọi thứ ngoài phiếu (robot trợ lý,
 * thanh báo mất mạng, hộp thoại) bị ẩn vì phiếu được đưa ra một nút riêng ở cuối `body`.
 */
export const PRINT_CSS = `
@page { size: A4; margin: 20mm 15mm 20mm 25mm; }
body.print-mode > *:not(.print-portal) { display: none !important; }
body.print-mode { background: #e9e9e9 !important; color: #000; margin: 0; }
.print-portal { color-scheme: light; font-family: 'Times New Roman', Times, 'Liberation Serif', serif; font-size: 13pt; line-height: 1.3; color: #000; }
.print-portal * { box-sizing: border-box; }
.pp-toolbar { position: sticky; top: 0; z-index: 5; display: flex; flex-wrap: wrap; align-items: center; gap: 12px; padding: 8px 16px; background: #fff; border-bottom: 1px solid #c9c9c9; font-family: system-ui, 'Segoe UI', Arial, sans-serif; font-size: 14px; color: #000; }
.pp-alert { margin: 8px 16px 0; padding: 8px 12px; border: 1px solid #ffa39e; background: #fff1f0; color: #820014; font-family: system-ui, 'Segoe UI', Arial, sans-serif; font-size: 14px; }
.pp-loading { padding: 24px; text-align: center; font-family: system-ui, 'Segoe UI', Arial, sans-serif; font-size: 14px; }
.pp-sheet { background: #fff; color: #000; width: 210mm; max-width: 100%; margin: 12px auto; padding: 20mm 15mm 20mm 25mm; box-shadow: 0 1px 6px rgba(0,0,0,.25); overflow-wrap: anywhere; }
.pp-sheet h1, .pp-sheet h2 { margin: 0; font-size: 13pt; font-weight: 700; }
.pp-head { width: 100%; border-collapse: collapse; margin-bottom: 8px; }
.pp-head td { width: 50%; text-align: center; vertical-align: top; padding: 0 4px; font-size: 11pt; }
.pp-head .pp-nb { font-weight: 700; }
.pp-head .pp-under { display: inline-block; border-top: 1px solid #000; padding-top: 2px; font-weight: 700; }
.pp-draft { font-size: 10pt; font-weight: 700; border: 1px solid #000; display: inline-block; padding: 0 6px; margin-bottom: 4px; }
.pp-title { text-align: center; margin: 12px 0 2px; }
.pp-sub { text-align: center; font-style: italic; margin: 0 0 10px; }
.pp-note { font-size: 11pt; font-style: italic; margin: 0 0 6px; }
.pp-field { margin: 0 0 3px; }
.pp-sec { margin: 12px 0 4px; font-weight: 700; break-after: avoid; page-break-after: avoid; }
.pp-keep { break-inside: avoid; page-break-inside: avoid; }
.pp-table { width: 100%; border-collapse: collapse; table-layout: fixed; }
.pp-table th, .pp-table td { border: 1px solid #000; padding: 1px 4px; vertical-align: top; font-size: 11.5pt; line-height: 1.2; }
.pp-table th { text-align: center; font-weight: 700; }
.pp-table thead { display: table-header-group; }
.pp-table tr { break-inside: avoid; page-break-inside: avoid; }
.pp-num { text-align: center; white-space: nowrap; }
.pp-b { font-weight: 700; }
.pp-i { font-style: italic; }
.pp-idx td { text-align: center; font-style: italic; }
.pp-line { margin: 0 0 2px; white-space: pre-wrap; }
.pp-dots { border-bottom: 1px dotted #000; min-height: 1.6em; }
.pp-text { white-space: pre-wrap; margin: 0 0 3px 12px; }
.pp-sign { width: 100%; border-collapse: collapse; margin-top: 14px; break-inside: avoid; page-break-inside: avoid; }
.pp-sign td { width: 50%; text-align: center; vertical-align: top; padding: 0 4px; }
.pp-sign .pp-space { height: 26mm; }
.pp-box { font-family: 'Segoe UI Symbol', 'DejaVu Sans', 'Noto Sans Symbols 2', sans-serif; }
.pp-rank { margin: 0 0 4px 12px; }
.pp-tasks th, .pp-tasks td { font-size: 9pt; padding: 1px 2px; }
.pp-tasks .pp-name { text-align: left; }
@media screen and (max-width: 800px) {
  .pp-sheet { width: auto; margin: 8px; padding: 12px; }
  .pp-sheet .pp-table { table-layout: auto; }
}
@media print {
  body.print-mode { background: #fff !important; }
  .pp-noprint { display: none !important; }
  .pp-sheet { width: auto; max-width: none; margin: 0; padding: 0 0.5mm; box-shadow: none; break-after: page; page-break-after: always; }
  .pp-sheet:last-child { break-after: auto; page-break-after: auto; }
}
`
