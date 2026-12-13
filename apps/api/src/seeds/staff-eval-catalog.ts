// Danh mục công việc quy đổi theo vị trí (D-125), trích từ các bảng danh mục của trường.
// Dữ liệu khởi tạo cho `seedStaffEvalCatalog`; sau khi nạp, Quản trị sửa trên web.
import type { StaffEvalFormula } from '@sotd/shared'

export type CatalogItem = {
  section: string
  name: string
  description: string
  unit: string
  annualQty: number
  complexity: number
  coefficient: number
  note: string | null
}
export type CatalogPosition = {
  key: string
  name: string
  formula: StaffEvalFormula
  quotaGroup: string
  teamQuantities: boolean
  items: CatalogItem[]
}

export const STAFF_EVAL_DEPARTMENT_NAMES = [
  'Tự nhiên 1',
  'Tự nhiên 2',
  'Xã hội 1',
  'Xã hội 2',
  'Hành chính - Nuôi dưỡng'
] as const

const I = (
  section: string,
  name: string,
  description: string,
  unit: string,
  annualQty: number,
  complexity: number,
  coefficient: number,
  note: string | null = null
): CatalogItem => ({ section, name, description, unit, annualQty, complexity, coefficient, note })

// prettier-ignore
export const STAFF_EVAL_CATALOG: CatalogPosition[] = [
  {
    key: 'hieu_truong',
    name: 'Hiệu trưởng',
    formula: 'MANAGER',
    quotaGroup: 'Quản lý',
    teamQuantities: false,
    items: [
      I('Nhiệm vụ giảng dạy', 'Giảng dạy theo quy định', 'Dạy học. Sản phẩm: 01 tiết dạy đúng PPCT, đảm bảo chất lượng (theo TT 05/2025/TT-BGDĐT)', 'tiết', 70, 2, 1, 'Nhiệm vụ bắt buộc, quy đổi riêng không dùng ĐVQLC (coi 1 tiết = 1 đơn vị)'),
      I('Quản lý tổ chức, bộ máy, nhân sự', 'Quản trị tổ chức, nhân sự', 'Xây dựng và ban hành các quyết định phân công nhiệm vụ, kiện toàn tổ chức, bổ nhiệm tổ trưởng, tổ phó (Bao gồm cả xây dựng chiến lược, quy hoạch). Sản phẩm: 01 bộ hồ sơ/quyết định hoàn chỉnh', 'bộ', 4, 4, 5),
      I('Quản lý tổ chức, bộ máy, nhân sự', 'Xây dựng và ban hành quy chế nội bộ', 'Xây dựng hoặc điều chỉnh Quy chế chi tiêu nội bộ, Quy chế thi đua khen thưởng, Nội quy. Sản phẩm: 01 bản quy chế được ban hành', 'bản', 3, 4, 8),
      I('Quản lý tổ chức, bộ máy, nhân sự', 'Đánh giá, xếp loại, thi đua – khen thưởng', 'Tổ chức đánh giá cán bộ, giáo viên, nhân viên định kỳ (tháng, quý, năm) và xét thi đua. Sản phẩm: 01 báo cáo tổng hợp kết quả, danh sách khen thưởng', 'báo cáo', 4, 4, 6),
      I('Quản lý tài chính, tài sản, cơ sở vật chất', 'Quản lý tài chính', 'Lập dự toán, phê duyệt quyết toán, báo cáo tài chính năm. Sản phẩm: 01 bộ báo cáo tài chính', 'bộ', 1, 5, 15),
      I('Quản lý tài chính, tài sản, cơ sở vật chất', 'Quản lý tài sản, cơ sở vật chất', 'Chỉ đạo kiểm kê, mua sắm, sửa chữa, thanh lý tài sản; báo cáo định kỳ. Sản phẩm: 01 báo cáo kiểm kê, phương án mua sắm/sửa chữa được duyệt', 'báo cáo', 4, 4, 4),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Chỉ đạo xây dựng kế hoạch giáo dục', 'Phê duyệt kế hoạch giáo dục nhà trường (năm học, học kỳ, môn học, hoạt động trải nghiệm, GDĐP). Sản phẩm: 01 bộ kế hoạch được phê duyệt', 'bộ', 3, 4, 6),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Quản lý hoạt động kiểm tra, đánh giá, thi cử', 'Phê duyệt kế hoạch kiểm tra, coi thi, chấm thi; phê duyệt kết quả thi, xét tốt nghiệp. Sản phẩm: 01 báo cáo kết quả thi, quyết định công nhận tốt nghiệp', 'báo cáo', 5, 4, 4),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Chỉ đạo công tác quản lý chất lượng, kiểm định', 'Phê duyệt kế hoạch tự đánh giá, báo cáo tự đánh giá, kế hoạch cải tiến chất lượng. Sản phẩm: 01 bộ hồ sơ kiểm định được phê duyệt', 'bộ', 1, 5, 12),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Chỉ đạo bồi dưỡng HSG, phụ đạo HS yếu', 'Phê duyệt kế hoạch, tổng kết các hoạt động bồi dưỡng, phụ đạo. Sản phẩm: 01 báo cáo tổng kết', 'báo cáo', 2, 3, 3),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Chỉ đạo hoạt động khoa học công nghệ, chuyển đổi số', 'Phê duyệt kế hoạch, báo cáo cuộc thi KHKT, sáng kiến, ứng dụng CNTT. Sản phẩm: 01 báo cáo tổng hợp', 'báo cáo', 2, 4, 5),
      I('Quản lý học sinh, nội trú, an toàn', 'Quản lý học sinh', 'Phê duyệt kết quả xếp loại, khen thưởng, kỷ luật học sinh; danh sách lên lớp, lưu ban. Sản phẩm: 01 quyết định, danh sách', 'quyết định', 3, 4, 5),
      I('Quản lý học sinh, nội trú, an toàn', 'Quản lý nội trú, nuôi dưỡng', 'Chỉ đạo, kiểm tra công tác nuôi dưỡng, vệ sinh an toàn thực phẩm; báo cáo định kỳ. Sản phẩm: 01 báo cáo kết quả nuôi dưỡng (tháng/quý)', 'báo cáo', 9, 3, 3),
      I('Quản lý học sinh, nội trú, an toàn', 'Xây dựng môi trường an toàn, phòng chống bạo lực, PCCC', 'Ban hành kế hoạch, quy chế; báo cáo kết quả thực hiện. Sản phẩm: 01 bộ kế hoạch, báo cáo', 'bộ', 3, 4, 5),
      I('Công tác hành chính, thanh tra, phối hợp', 'Kiểm tra nội bộ', 'Ban hành kế hoạch, quyết định kiểm tra, báo cáo kết quả. Sản phẩm: 01 báo cáo kiểm tra', 'báo cáo', 4, 4, 6),
      I('Công tác hành chính, thanh tra, phối hợp', 'Quản trị hành chính, văn thư', 'Xử lý, phê duyệt hệ thống văn bản đến/đi (công văn, tờ trình, báo cáo thường xuyên). Sản phẩm: 01 văn bản được xử lý', 'văn bản', 500, 2, 0.1),
      I('Công tác hành chính, thanh tra, phối hợp', 'Báo cáo, nhiệm vụ cấp trên giao', 'Hoàn thành các báo cáo định kỳ, đột xuất (tổng kết, sơ kết, thống kê). Sản phẩm: 01 báo cáo', 'báo cáo', 15, 3, 4),
      I('Công tác hành chính, thanh tra, phối hợp', 'Phối hợp gia đình – địa phương, giải quyết khiếu nại', 'Xây dựng kế hoạch phối hợp; tổ chức họp phụ huynh; giải quyết đơn thư. Sản phẩm: 01 kế hoạch, biên bản, quyết định giải quyết', 'kế hoạch, biên bản', 8, 4, 4),
      I('Nhiệm vụ đặc thù PTDTNT', 'Giáo dục dân tộc, văn hóa truyền thống', 'Phê duyệt kế hoạch tổ chức ngày hội văn hóa, câu lạc bộ dân tộc; báo cáo kết quả. Sản phẩm: 01 báo cáo tổng kết', 'báo cáo', 3, 3, 4),
      I('Nhiệm vụ đặc thù PTDTNT', 'Chỉ đạo công tác tuyển sinh', 'Phê duyệt kế hoạch, quyết định trúng tuyển. Sản phẩm: 01 bộ hồ sơ tuyển sinh', 'bộ', 1, 5, 10),
      I('Nhiệm vụ khác', 'Nhiệm vụ đột xuất', 'Xử lý công việc phát sinh (thanh tra, kiểm tra đột xuất, họp đột xuất). Sản phẩm: 01 báo cáo/01 lần xử lý', 'lần', 10, 3, 2)
    ]
  },
  {
    key: 'pho_hieu_truong',
    name: 'Phó Hiệu trưởng',
    formula: 'MANAGER',
    quotaGroup: 'Quản lý',
    teamQuantities: false,
    items: [
      I('Nhiệm vụ giảng dạy', 'Giảng dạy theo quy định', 'Dạy học', 'tiết', 140, 2, 1),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Xây dựng, phê duyệt kế hoạch chuyên môn', 'Phê duyệt kế hoạch giáo dục của tổ/nhóm chuyên môn, kế hoạch dạy học 2 buổi/ngày, HĐTNHN, GDĐP', 'bộ', 4, 3, 4),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Chỉ đạo tổ chức thực hiện CTGDPT, đổi mới PPDH', 'Báo cáo sơ kết, tổng kết chuyên đề đổi mới PPDH, ứng dụng CNTT trong dạy học', 'báo cáo', 4, 3, 4),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Chỉ đạo công tác kiểm tra, đánh giá, thi cử', 'Phê duyệt kế hoạch kiểm tra; tổ chức coi thi, chấm thi; phê duyệt kết quả', 'đợt', 8, 4, 5),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Chỉ đạo công tác quản lý chất lượng, kiểm định', 'Xây dựng kế hoạch tự đánh giá, báo cáo tự đánh giá, kế hoạch cải tiến chất lượng', 'bộ hồ sơ', 2, 4, 8),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Chỉ đạo bồi dưỡng HSG, phụ đạo HS yếu', 'Phê duyệt kế hoạch, tổ chức, giám sát, báo cáo kết quả', 'báo cáo tổng kết', 2, 3, 5),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Chỉ đạo hoạt động khoa học công nghệ, chuyển đổi số', 'Phê duyệt kế hoạch, tổ chức cuộc thi KHKT, Sáng tạo thanh thiếu niên, ứng dụng AI, chuyển đổi số', 'báo cáo tổng hợp', 2, 4, 6),
      I('Quản lý chuyên môn, chất lượng giáo dục', 'Phụ trách tổ chuyên môn, nghiệp vụ', 'Dự giờ, sinh hoạt cùng tổ, đánh giá giáo viên, hồ sơ tổ', 'báo cáo kiểm tra', 4, 3, 4),
      I('Quản lý học sinh, nội trú, an toàn trường học', 'Quản lý học sinh (nề nếp, kỷ luật, khen thưởng)', 'Báo cáo tình hình vi phạm, đề xuất khen thưởng/kỷ luật, tổ chức họp Hội đồng kỷ luật', 'báo cáo, biên bản', 6, 3, 4),
      I('Quản lý học sinh, nội trú, an toàn trường học', 'Quản lý nội trú, nuôi dưỡng, VSATTP', 'Chỉ đạo, kiểm tra công tác nuôi dưỡng, lưu mẫu thức ăn, vệ sinh bếp ăn, an toàn thực phẩm', 'báo cáo định kỳ (tháng/quý)', 9, 3, 3),
      I('Quản lý học sinh, nội trú, an toàn trường học', 'Tổ chức hoạt động ngoài giờ lên lớp, văn hóa, văn nghệ, TDTT', 'Kế hoạch, báo cáo tổng kết các hoạt động (Hội thao GDQPAN, Hội khỏe Phù Đổng, văn nghệ)', 'kế hoạch, báo cáo', 6, 3, 4),
      I('Quản lý học sinh, nội trú, an toàn trường học', 'Đảm bảo an ninh trật tự, PCCC, an toàn trường học', 'Kế hoạch, báo cáo kiểm tra PCCC, an ninh, phòng chống bạo lực học đường', 'báo cáo', 4, 3, 4),
      I('Quản lý học sinh, nội trú, an toàn trường học', 'Chỉ đạo công tác y tế trường học', 'Kiểm tra, giám sát công tác y tế, phòng dịch, sổ sức khỏe học sinh', 'báo cáo', 4, 2, 3),
      I('Quản lý cơ sở vật chất, thiết bị, công nghệ thông tin', 'Quản lý cơ sở vật chất, thiết bị dạy học', 'Chỉ đạo kiểm kê, mua sắm, sửa chữa, thanh lý; báo cáo định kỳ', 'báo cáo', 4, 3, 4),
      I('Quản lý cơ sở vật chất, thiết bị, công nghệ thông tin', 'Chỉ đạo ứng dụng CNTT, chuyển đổi số', 'Phê duyệt kế hoạch, báo cáo kết quả ứng dụng CNTT, học bạ số, phần mềm quản lý', 'báo cáo', 4, 4, 5),
      I('Công tác hành chính, thi đua, phối hợp', 'Kiểm tra nội bộ (theo lĩnh vực phụ trách)', 'Kế hoạch kiểm tra, biên bản, báo cáo kết quả', 'báo cáo', 4, 4, 5),
      I('Công tác hành chính, thi đua, phối hợp', 'Công tác thi đua, khen thưởng', 'Tổng hợp kết quả thi đua tháng, quý, năm; đề xuất khen thưởng', 'báo cáo', 4, 3, 4),
      I('Công tác hành chính, thi đua, phối hợp', 'Báo cáo, nhiệm vụ cấp trên giao', 'Hoàn thành các báo cáo định kỳ, đột xuất theo lĩnh vực phụ trách', 'báo cáo', 15, 3, 3),
      I('Công tác hành chính, thi đua, phối hợp', 'Phối hợp với gia đình, địa phương, các tổ chức', 'Xây dựng kế hoạch phối hợp; tổ chức họp phụ huynh; giải quyết khiếu nại (nếu có)', 'kế hoạch, biên bản', 6, 3, 4),
      I('Nhiệm vụ đặc thù PTDTNT', 'Giáo dục dân tộc, văn hóa truyền thống', 'Phê duyệt kế hoạch tổ chức ngày hội văn hóa, câu lạc bộ dân tộc; báo cáo kết quả', 'báo cáo', 3, 3, 4),
      I('Nhiệm vụ đặc thù PTDTNT', 'Quản lý học sinh nội trú (giám sát tự học tối, sinh hoạt)', '01 buổi trực quản sinh (hoặc giám sát)', 'buổi', 210, 2, 1),
      I('Nhiệm vụ đặc thù PTDTNT', 'Tổ chức các hoạt động giáo dục đặc thù', 'Gồm: trải nghiệm văn hóa, nghề truyền thống. Kế hoạch, báo cáo, sản phẩm', 'kế hoạch, báo cáo', 4, 3, 4),
      I('Nhiệm vụ khác', 'Tham gia các hội đồng (thi đua, kỷ luật, tư vấn, tuyển sinh)', '01 cuộc họp có biên bản, kết luận', 'cuộc', 12, 2, 1),
      I('Nhiệm vụ khác', 'Nhiệm vụ đột xuất do Hiệu trưởng phân công', '01 lần xử lý công việc phát sinh', 'lần', 10, 3, 2)
    ]
  },
  {
    key: 'giao_vien',
    name: 'Giáo viên',
    formula: 'STAFF',
    quotaGroup: 'Giáo viên',
    teamQuantities: false,
    items: [
      I('Giảng dạy chính khóa', 'Dạy học theo phân công', 'Dạy học chính khóa / 01 tiết dạy đúng kế hoạch, đảm bảo chất lượng', 'tiết', 525, 2, 1, 'Định mức 15 tiết/tuần × 35 tuần (theo TT05)'),
      I('Công tác chủ nhiệm', 'Chủ nhiệm lớp', 'Quản lý, giáo dục học sinh lớp / Hoàn thành nhiệm vụ GVCN trong 01 tuần', 'tuần', 35, 3, 4, 'Giảm 4 tiết/tuần (Điều 9 TT05)'),
      I('Nhiệm vụ kiêm nhiệm (giảm định mức)', 'Tổ trưởng chuyên môn', 'Điều hành tổ chuyên môn / Hoàn thành nhiệm vụ TTCM trong 01 tuần', 'tuần', 35, 3, 3, 'Giảm 3 tiết/tuần (Điều 9 TT05)'),
      I('Nhiệm vụ kiêm nhiệm (giảm định mức)', 'Tổ phó chuyên môn', 'Hỗ trợ tổ trưởng / Hoàn thành nhiệm vụ TPCM trong 01 tuần', 'tuần', 35, 2, 1, 'Giảm 1 tiết/tuần (Điều 9 TT05)'),
      I('Nhiệm vụ kiêm nhiệm (giảm định mức)', 'Bí thư Đoàn trường', 'Tổ chức hoạt động Đoàn (trường có ≥28 lớp) / Hoàn thành nhiệm vụ Bí thư Đoàn trong 01 tuần /', 'tuần', 35, 3, 14.5, 'Giảm 4 tiết/tuần (Điều 10 TT05). Trường cần xem lại hệ số'),
      I('Nhiệm vụ kiêm nhiệm (giảm định mức)', 'Phó Bí thư Đoàn', 'Hỗ trợ Bí thư Đoàn / Hoàn thành nhiệm vụ Phó Bí thư trong 01 tuần', 'tuần', 35, 2, 5.1, 'Thực tế có thể giảm 2 tiết/tuần (cần Hiệu trưởng quyết định). Trường cần xem lại hệ số'),
      I('Bồi dưỡng, phụ đạo, ôn thi', 'Bồi dưỡng học sinh giỏi', 'Dạy 01 tiết thực tế (theo kế hoạch) / Tiết dạy bồi dưỡng', 'tiết', 28, 4, 2, 'Tối đa 2 tiết chuẩn/tiết dạy (Khoản 4 Điều 13 TT05)'),
      I('Bồi dưỡng, phụ đạo, ôn thi', 'Ôn thi tốt nghiệp THPT', 'Dạy 01 tiết thực tế / Tiết dạy ôn thi', 'tiết', 60, 3, 1.5, 'Tương đương dạy phụ đạo (Khoản 3 Điều 13 TT05)'),
      I('Bồi dưỡng, phụ đạo, ôn thi', 'Phụ đạo học sinh yếu, kém', 'Dạy 01 tiết thực tế / Tiết dạy phụ đạo', 'tiết', 34, 2, 1.5, 'Khoản 3 Điều 13 TT05'),
      I('Hoạt động giáo dục ngoài giờ/buổi 2', 'Dạy học STEM/STEAM, KNS, NLS, ...', '01 tiết dạy theo kế hoạch nhà trường / Tiết dạy (buổi 2)', 'tiết', 35, 2, 1, 'Là nhiệm vụ giảng dạy bình thường, không quy đổi thêm'),
      I('Hoạt động giáo dục ngoài giờ/buổi 2', 'Tổ chức hoạt động văn hóa, văn nghệ, TDTT, ngoại khóa, sinh hoạt nội trú', '01 buổi hoạt động (không phải dạy học chính khóa) / Buổi tổ chức', 'buổi', 9, 2, 2, 'Mỗi buổi ≈ 2 tiết, quy đổi 2 tiết chuẩn'),
      I('Công tác chuyên môn khác', 'Xây dựng sáng kiến kinh nghiệm (được công nhận cấp trường trở lên)', '2 sáng kiến hoàn chỉnh', 'sáng kiến', 1, 4, 10, 'Thời gian ước lượng 10 ngày công'),
      I('Công tác chuyên môn khác', 'Hướng dẫn học sinh nghiên cứu KHKT, tham gia cuộc thi', 'Cuộc thi IOE, Olympic, Sáng tạo, Tin học trẻ. 2 đề tài / cuộc thi', 'đề tài', 1, 4, 15, 'Hướng dẫn chuyên sâu, tương đương 15 tiết'),
      I('Công tác chuyên môn khác', 'Báo cáo chuyên đề/báo cáo viên hội thảo (cấp trường, liên trường, Sở)', '2 báo cáo (có văn bản)', 'báo cáo', 3, 3, 4, 'Chuẩn bị + trình bày ~4 tiết'),
      I('Công tác chuyên môn khác', 'Thi giáo viên dạy giỏi cấp cơ sở', '2 lần tham gia (soạn bài, dự thi)', 'lần', 1, 3, 6),
      I('Công tác chuyên môn khác', 'Thi giáo viên dạy giỏi cấp tỉnh', '2 lần tham gia', 'lần', 1, 4, 12),
      I('Công tác chuyên môn khác', 'Ra đề thi (HSG cấp trường, thi thử TN THPT)', '2 bộ đề hoàn chỉnh', 'bộ', 4, 3, 4, 'Gộp các lần ra đề'),
      I('Công tác chuyên môn khác', 'Ra đề thi HSG cấp tỉnh/thi thử cấp tỉnh/tham gia ngân hàng đề của Bộ', '2 bộ đề', 'bộ', 1, 5, 12),
      I('Công tác chuyên môn khác', 'Xây dựng học liệu số (bài giảng điện tử, video, ...)', '2 học liệu', 'học liệu', 35, 2, 1, 'Mỗi học liệu ước lượng 1 tiết chuẩn'),
      I('Công tác chuyên môn khác', 'Hoàn thiện hồ sơ, sổ sách, kế hoạch cá nhân', '2 bộ hồ sơ (kế hoạch giáo dục, sổ chủ nhiệm…) cho cả năm', 'bộ/năm', 1, 3, 10),
      I('Công tác chuyên môn khác', 'Kiểm tra, đánh giá, cập nhật điểm trên phần mềm', 'Xử lý điểm cho 01 lớp trong 01 học kỳ', 'lớp/học kỳ', 2, 2, 2, 'Mỗi lớp/học kỳ khoảng 2 tiết'),
      I('Nhiệm vụ đặc thù trường PTDTNT', 'Giáo dục văn hóa truyền thống dân tộc', 'Gồm: ngày hội, Tết, sinh hoạt văn hóa. 2 buổi tham gia/tổ chức', 'buổi', 4, 2, 2),
      I('Nhiệm vụ đặc thù trường PTDTNT', 'Trực ban theo lịch nhà trường', '2 buổi trực (tham gia quản lý, xử lý công việc)', 'buổi', 48, 1, 1),
      I('Nhiệm vụ khác', 'Tham gia hoạt động vì cộng đồng (do Sở/ngành, tỉnh yêu cầu)', '2 buổi', 'buổi', 4, 1, 1),
      I('Nhiệm vụ khác', 'Nhiệm vụ đột xuất do Hiệu trưởng/Sở GDĐT phân công', 'Gồm: coi thi, chuyển đổi số, hội đồng… 2 lần', 'lần', 9, 2, 2),
      I('Nhiệm vụ khác', 'Coi thi do Sở điều động (HSG, tuyển sinh, TN THPT)', '01 buổi coi thi', 'buổi', 9, 3, 3),
      I('Nhiệm vụ khác', 'Chấm thi do Sở điều động (HSG, tuyển sinh, TN THPT)', '01 buổi chấm thi (theo phân công của Hội đồng chấm)', 'buổi', 16, 3, 4),
      I('Nhiệm vụ khác', 'Tham dự tập huấn do Sở GD&ĐT tổ chức', 'Gồm: chuyên môn, nghiệp vụ, CĐS, CNTT, ATTP, PCCC… 01 buổi/lớp tập huấn', 'buổi', 12, 2, 2),
      I('Nhiệm vụ khác', 'Xây dựng báo cáo chuyên đề tập huấn (tài liệu, slide)', '01 bộ tài liệu hoàn chỉnh (dùng cho tập huấn cấp trường/cấp tỉnh)', 'bộ', 2, 4, 10),
      I('Nhiệm vụ khác', 'Tập huấn, bồi dưỡng lại cho cán bộ, giáo viên trong trường', 'Gồm: báo cáo viên. 01 buổi (khoảng 3-4 tiếng) chuẩn bị nội dung, trình bày, hướng dẫn đồng nghiệp', 'buổi', 3, 3, 4)
    ]
  },
  {
    key: 'ke_toan',
    name: 'Kế toán',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: [
      I('Báo cáo tài chính định kỳ', 'Lập báo cáo tài chính tháng', '01 BCTC tháng (đầy đủ biểu mẫu, đối chiếu)', 'Báo cáo tài chính tháng', 12, 4, 1, 'Đơn vị chuẩn'),
      I('Báo cáo tài chính định kỳ', 'Lập báo cáo tài chính quý', '01 BCTC quý (tổng hợp 3 tháng)', 'Báo cáo tài chính quý', 4, 4, 2, 'Tốn gấp đôi thời gian so với tháng'),
      I('Báo cáo tài chính định kỳ', 'Lập báo cáo tài chính năm, quyết toán năm', '01 BCTC năm + báo cáo quyết toán', 'Báo cáo, quyết toán', 1, 5, 8, 'Rất phức tạp, nhiều đối chiếu'),
      I('Lập dự toán, kế hoạch ngân sách', 'Lập dự toán ngân sách năm', '01 bộ dự toán năm', 'Dự toán được duyệt', 1, 4, 4),
      I('Lập dự toán, kế hoạch ngân sách', 'Điều chỉnh dự toán, phân bổ kinh phí quý/tháng', '01 lần điều chỉnh/phân bổ', 'Quyết định, thông báo', 8, 3, 1),
      I('Xử lý chứng từ, hạch toán hàng ngày', 'Lập, kiểm tra, hạch toán chứng từ thu chi', 'Gồm: phiếu thu, phiếu chi, hóa đơn. Xử lý 01 chứng từ (bao gồm kiểm tra, ghi sổ)', 'Chứng từ được hạch toán', 600, 2, 0.05, 'Mỗi ngày ~20 chứng từ, ước lượng thời gian 5-10 phút/chứng từ'),
      I('Xử lý chứng từ, hạch toán hàng ngày', 'Lập bảng lương, phụ cấp, BHXH, BHYT, các chế độ', '01 kỳ lương tháng', 'Bảng lương, chứng từ', 12, 3, 1.5, 'Thường tốn 1-2 ngày/tháng'),
      I('Xử lý chứng từ, hạch toán hàng ngày', 'Theo dõi sổ quỹ tiền mặt, lập phiếu thu/chi', '01 tháng theo dõi quỹ (đối chiếu với thủ quỹ)', 'Sổ quỹ, báo cáo tồn quỹ', 12, 2, 0.5),
      I('Xử lý chứng từ, hạch toán hàng ngày', 'Cập nhật dữ liệu trên phần mềm kế toán', '01 tháng nhập liệu', 'Dữ liệu đầy đủ', 12, 2, 0.5),
      I('Đối chiếu, công khai, báo cáo cấp trên', 'Đối chiếu với Kho bạc, ngân hàng', '01 lần đối chiếu tháng', 'Biên bản đối chiếu', 12, 3, 0.8),
      I('Đối chiếu, công khai, báo cáo cấp trên', 'Lập báo cáo tài chính gửi cấp trên, cơ quan thuế', '01 lần gửi báo cáo (có thể gộp với 1.1)', 'Báo cáo đã nộp', 12, 3, 0.2, '(tính thêm công gửi, theo dõi)'),
      I('Đối chiếu, công khai, báo cáo cấp trên', 'Công khai tài chính (theo quy định)', '01 lần công khai quý', 'Biên bản, văn bản', 4, 2, 0.5),
      I('Quản lý tài sản, kiểm kê', 'Theo dõi tài sản, thẻ tài sản', '01 lần cập nhật thẻ tài sản (năm)', 'Hồ sơ tài sản', 1, 3, 2),
      I('Quản lý tài sản, kiểm kê', 'Kiểm kê tài sản định kỳ (năm)', '01 đợt kiểm kê toàn trường', 'Biên bản kiểm kê', 1, 4, 3),
      I('Quản lý tài sản, kiểm kê', 'Lập hồ sơ mua sắm, thanh lý tài sản', '01 hồ sơ (mua sắm hoặc thanh lý)', 'Hồ sơ hoàn chỉnh', 6, 3, 1),
      I('Quản lý hồ sơ, lưu trữ, chuẩn bị kiểm tra', 'Sắp xếp, lưu trữ chứng từ, sổ sách', '01 lần rà soát lưu trữ (quý)', 'Hồ sơ khoa học', 4, 2, 0.5),
      I('Quản lý hồ sơ, lưu trữ, chuẩn bị kiểm tra', 'Chuẩn bị hồ sơ cho thanh tra, kiểm toán', '01 đợt kiểm tra (dự kiến)', 'Hồ sơ theo yêu cầu', 2, 4, 3),
      I('Nhiệm vụ khác', 'Tham gia hồ sơ thi, các hoạt động đột xuất theo phân công', '01 công việc phát sinh', 'Sản phẩm cụ thể', 10, 2, 0.5)
    ]
  },
  {
    key: 'van_thu',
    name: 'Văn thư',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: [
      I('Xử lý văn bản đến', 'Tiếp nhận, đăng ký, trình lãnh đạo và chuyển giao văn bản đến', 'Xử lý hoàn chỉnh 01 văn bản đến', 'văn bản', 1000, 2, 1, 'Đơn vị chuẩn (ước lượng trung bình 3-4 văn bản/ngày × 260 ngày làm việc ≈ 1000)'),
      I('Xử lý văn bản đi', 'Soạn thảo, trình ký, đóng dấu, phát hành 01 văn bản đi', 'Gồm: hành chính thông thường. 01 văn bản đi hoàn chỉnh', 'văn bản', 300, 3, 1.5, 'Tốn nhiều thời gian hơn văn bản đến, ước lượng 1.5'),
      I('Xử lý văn bản đi', 'Soạn thảo văn bản phức tạp (báo cáo tổng kết, đề án, kế hoạch lớn)', '01 văn bản', 'văn bản', 20, 4, 8),
      I('Lưu trữ hồ sơ, sổ sách', 'Sắp xếp, lưu trữ văn bản đến/đi (theo quý)', '01 lần lưu trữ (sắp xếp, đóng tập, ghi nhãn, lưu kho)', 'quý', 4, 2, 4, 'Mỗi quý tốn khoảng 4 tiếng ≈ 4 đơn vị'),
      I('Lưu trữ hồ sơ, sổ sách', 'Quản lý sổ đăng bộ, học bạ, hồ sơ chuyển trường', '01 lần cập nhật, chỉnh lý (năm)', 'bộ/năm', 1, 3, 10),
      I('Lưu trữ hồ sơ, sổ sách', 'Số hóa văn bản, lưu trữ điện tử vào hệ thống', '01 lần cập nhật (quý)', 'quý', 4, 3, 5),
      I('Quản lý hành chính và dữ liệu', 'Quản lý con dấu, sổ đóng dấu, lưu trữ hồ sơ hành chính', '01 tháng theo dõi, kiểm tra', 'tháng', 12, 1, 0.5),
      I('Quản lý hành chính và dữ liệu', 'Cập nhật dữ liệu văn bản trên hệ thống quản lý công văn điện tử', '01 tháng cập nhật', 'tháng', 12, 2, 1),
      I('Quản lý hành chính và dữ liệu', 'Theo dõi thực hiện kết luận, báo cáo hành chính/đột xuất', '01 lần theo dõi, tổng hợp (tháng)', 'tháng', 12, 3, 2),
      I('Nhiệm vụ khác', 'Nhiệm vụ đột xuất do Hiệu trưởng phân công', 'Gồm: hồ sơ thi, phối hợp hoạt động, trực… 01 lần', 'lần', 12, 2, 1)
    ]
  },
  {
    key: 'thu_vien',
    name: 'Thư viện',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: [
      I('Phục vụ bạn đọc (nghiệp vụ cốt lõi)', 'Mượn/trả sách, thẻ bạn đọc', 'Phục vụ 01 lượt bạn đọc mượn hoặc trả sách (không bao gồm tiết đọc tại chỗ)', 'lượt mượn/trả', 4000, 2, 1, 'Đây là sản phẩm chuẩn. SL năm tính trung bình cho trường khoảng 400 HS, mỗi HS mượn 5-10 lần/năm.'),
      I('Phục vụ bạn đọc (nghiệp vụ cốt lõi)', 'Hướng dẫn bạn đọc tìm kiếm tài liệu', 'Hướng dẫn 01 lượt (có thể nhóm nhỏ)', 'lượt hướng dẫn', 200, 2, 0.5, 'Thời gian ngắn hơn mượn trả.'),
      I('Xử lý tài liệu', 'Tiếp nhận, kiểm tra sách mới', 'Xử lý 01 đầu sách mới (nhập, đóng dấu, dán nhãn, vào sổ)', 'đầu sách được xử lý', 300, 3, 10, 'Mỗi đầu sách tốn ~20-30 phút, tương đương 10 lượt mượn.'),
      I('Xử lý tài liệu', 'Sắp xếp, chỉnh lý, bảo quản kho sách', '01 lần kiểm tra, sắp xếp toàn bộ kho (hoặc 01 tủ sách)', 'Báo cáo, kho sách ngăn nắp', 12, 3, 15, 'Mỗi lần tốn ~1-2 giờ.'),
      I('Xử lý tài liệu', 'Kiểm kê, thanh lý sách hư hỏng', '01 đợt kiểm kê định kỳ (cuối năm)', 'Báo cáo kiểm kê', 1, 4, 100, 'Đợt kiểm kê tốn nhiều ngày công.'),
      I('Tổ chức hoạt động', 'Giới thiệu sách (đầu sách mới, chủ điểm)', '01 đợt giới thiệu (bảng tin, bài viết, thuyết trình)', 'đợt', 12, 3, 5),
      I('Tổ chức hoạt động', 'Ngày hội đọc, CLB bạn yêu sách', '01 sự kiện (nửa ngày)', 'Kế hoạch, báo cáo', 2, 3, 20),
      I('Quản lý, báo cáo, phần mềm', 'Xây dựng kế hoạch tháng/năm', '01 bản kế hoạch', 'Kế hoạch', 2, 3, 10),
      I('Quản lý, báo cáo, phần mềm', 'Báo cáo định kỳ (tháng, học kỳ, năm)', '01 báo cáo', 'Báo cáo', 6, 3, 5),
      I('Quản lý, báo cáo, phần mềm', 'Cập nhật, vận hành phần mềm thư viện', '01 tháng vận hành, khắc phục sự cố nhỏ', 'Dữ liệu được cập nhật', 12, 3, 8),
      I('Quản lý, báo cáo, phần mềm', 'Hồ sơ, sổ sách, lưu trữ', '01 lần rà soát, chỉnh lý hồ sơ', 'Hồ sơ đầy đủ', 4, 3, 10),
      I('Nhiệm vụ khác', 'Nhiệm vụ đột xuất do Hiệu trưởng phân công', 'Gồm: tham gia hồ sơ thi, trực, v.v. 01 công việc phát sinh', 'Sản phẩm theo yêu cầu', 10, 3, 5)
    ]
  },
  {
    key: 'thiet_bi',
    name: 'Thiết bị',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: [
      I('Nghiệp vụ cốt lõi (cung cấp, quản lý thiết bị)', 'Cung cấp thiết bị cho giáo viên', 'Chuẩn bị, bàn giao, thu hồi, vệ sinh thiết bị cho 01 tiết dạy/buổi thực hành. Sản phẩm: 01 lần cung cấp đúng yêu cầu', 'lần', 300, 2, 1, 'Đơn vị chuẩn. Số lượng ước tính (trung bình 6-8 tiết có TBDH/ngày × 35 tuần)'),
      I('Nghiệp vụ cốt lõi (cung cấp, quản lý thiết bị)', 'Hướng dẫn giáo viên sử dụng thiết bị', 'Hướng dẫn 01 lần cho giáo viên (có thể theo nhóm nhỏ). Sản phẩm: 01 lần hướng dẫn', 'lần', 30, 2, 0.5, 'Thời gian ngắn hơn cung cấp, ước lượng 0.5'),
      I('Nghiệp vụ cốt lõi (cung cấp, quản lý thiết bị)', 'Phối hợp với giáo viên khai thác, sử dụng phòng học bộ môn', '01 buổi hỗ trợ kỹ thuật trong phòng thực hành (có mặt, hướng dẫn, xử lý sự cố)', 'buổi', 50, 2, 1.5, 'Mỗi buổi tương đương 1-2 tiết, quy đổi 1.5'),
      I('Quản lý, bảo quản, theo dõi', 'Theo dõi, ghi sổ mượn – trả thiết bị (thường xuyên)', '01 tháng theo dõi, cập nhật sổ sách mượn trả', 'tháng', 12, 1, 2, 'Mỗi tháng tốn khoảng 2-3 giờ ≈ 2 đơn vị chuẩn'),
      I('Quản lý, bảo quản, theo dõi', 'Kiểm kê tài sản, trang thiết bị (định kỳ)', '01 đợt kiểm kê toàn bộ (cuối năm hoặc theo yêu cầu)', 'lần', 2, 4, 15, 'Mỗi đợt tốn nhiều ngày công'),
      I('Quản lý, bảo quản, theo dõi', 'Cập nhật dữ liệu tài sản trên phần mềm quản lý', '01 tháng cập nhật, đồng bộ dữ liệu', 'tháng', 12, 2, 1),
      I('Quản lý, bảo quản, theo dõi', 'Sắp xếp, bảo trì, vệ sinh thiết bị, phòng thực hành', '01 lần tổng vệ sinh, bảo dưỡng (theo tháng)', 'tháng', 12, 2, 2),
      I('Quản lý, bảo quản, theo dõi', 'Quản lý hồ sơ, sổ sách thiết bị', 'Gồm: sổ tổng hợp, biên bản thanh lý, đề xuất mua sắm. 01 lần rà soát, chỉnh lý hồ sơ (quý)', 'quý', 4, 2, 1.5),
      I('Kế hoạch, báo cáo', 'Xây dựng kế hoạch công tác tháng, năm', '01 bản kế hoạch (tháng hoặc năm)', 'bản', 13, 2, 1, '12 tháng + 1 kế hoạch năm'),
      I('Kế hoạch, báo cáo', 'Lập kế hoạch sử dụng, mua sắm, sửa chữa, bảo trì thiết bị', 'Gồm: định kỳ và đột xuất. 01 kế hoạch (năm) hoặc đề xuất đột xuất', 'bản', 2, 3, 3),
      I('Kế hoạch, báo cáo', 'Báo cáo định kỳ (tháng, học kỳ, năm) về tình hình thiết bị', '01 báo cáo', 'báo cáo', 6, 2, 1.5),
      I('Kế hoạch, báo cáo', 'Ứng dụng CNTT trong quản lý; số hóa danh mục, báo cáo', '01 lần cập nhật danh mục số hóa (định kỳ hoặc khi có thay đổi)', 'lần', 4, 3, 3),
      I('Nhiệm vụ khác', 'Nhiệm vụ đột xuất do Hiệu trưởng phân công', 'Gồm: hồ sơ thi, tham gia hoạt động, chuyển đổi số, … 01 lần', 'lần', 10, 2, 1)
    ]
  },
  {
    key: 'y_te',
    name: 'Y tế',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: [
      I('Chăm sóc sức khỏe hàng ngày', 'Sơ cấp cứu, xử lý y tế thông thường', 'Khám, cấp thuốc, sơ cứu vết thương nhẹ, đau bụng, sốt nhẹ, đau đầu... cho 01 lượt học sinh. Sản phẩm: 01 lượt xử lý', 'lượt', 350, 2, 1, 'Đơn vị chuẩn. Ước lượng trung bình 1-2 lượt/ngày'),
      I('Chăm sóc sức khỏe hàng ngày', 'Sơ cứu ca nặng, xử lý đột xuất', 'Gồm: băng bó, tiêm, chuyển viện, theo dõi đặc biệt. 01 ca nặng (tai nạn, sốt cao, dị ứng nặng, chấn thương cần băng bó phức tạp)', 'ca', 15, 4, 6, 'Tốn nhiều thời gian, có thể kết hợp với bệnh viện'),
      I('Chăm sóc sức khỏe hàng ngày', 'Theo dõi bệnh mãn tính', 'Gồm: hen, tim mạch, đái tháo đường… 01 học sinh × 01 tháng (kiểm tra, nhắc uống thuốc, ghi chép)', 'tháng/HS', 20, 2, 0.5, 'Có thể có vài HS mạn tính'),
      I('Hồ sơ, sổ sách, báo cáo', 'Lập hồ sơ sức khỏe ban đầu cho 01 học sinh (đầu năm)', '01 bộ hồ sơ sức khỏe (khám, cân đo, tiền sử)', 'bộ', 500, 3, 0.2, 'Mỗi HS mất 5-10 phút, quy đổi 0.2'),
      I('Hồ sơ, sổ sách, báo cáo', 'Cập nhật sổ theo dõi sức khỏe hàng ngày', 'Gồm: ghi chép các ca bệnh, cấp thuốc. 01 tháng cập nhật', 'tháng', 12, 2, 1),
      I('Hồ sơ, sổ sách, báo cáo', 'Tổng hợp báo cáo y tế tháng, học kỳ, năm', '01 báo cáo', 'báo cáo', 6, 3, 2),
      I('Hồ sơ, sổ sách, báo cáo', 'Quản lý tủ thuốc, cấp phát, kiểm kê, đề xuất mua thuốc thiết yếu', '01 lần kiểm kê, đề xuất (quý)', 'quý', 4, 2, 1.5),
      I('Phòng dịch, vệ sinh, an toàn', 'Vệ sinh, khử khuẩn phòng y tế và khu vực cách ly', '01 lần (tuần)', 'tuần', 35, 1, 0.5),
      I('Phòng dịch, vệ sinh, an toàn', 'Tổ chức phun khử khuẩn toàn trường (định kỳ hoặc khi có dịch)', '01 đợt', 'đợt', 4, 3, 3),
      I('Phòng dịch, vệ sinh, an toàn', 'Xây dựng kế hoạch phòng dịch, tuyên truyền phòng bệnh', 'Gồm: treo bảng, phát tờ rơi, sinh hoạt. 01 kế hoạch + thực hiện tuyên truyền', 'đợt', 4, 3, 4),
      I('Phòng dịch, vệ sinh, an toàn', 'Theo dõi an toàn thực phẩm bếp ăn (kiểm tra đầu vào, lưu mẫu, ghi sổ)', '01 ngày (hoặc 01 ca)', 'ngày', 210, 2, 0.5, 'Mỗi ngày ăn (≈ 210 ngày/năm học) kiểm tra 30 phút → 0.5'),
      I('Phòng dịch, vệ sinh, an toàn', 'Kiểm tra vệ sinh trường lớp, ký túc xá (theo lịch hoặc đột xuất)', '01 lần kiểm tra (tuần)', 'tuần', 35, 1, 0.5),
      I('Phối hợp, khám định kỳ', 'Phối hợp với cơ quan y tế địa phương khám sức khỏe định kỳ cho học sinh', '01 đợt khám (2-3 ngày)', 'đợt', 2, 3, 10, 'Mỗi đợt khoảng 10 tiết chuẩn (công chuẩn bị, tổ chức, hồ sơ)'),
      I('Phối hợp, khám định kỳ', 'Tuyên truyền, phối hợp tiêm chủng / chiến dịch y tế', '01 đợt', 'đợt', 2, 2, 2),
      I('Nhiệm vụ khác', 'Nhiệm vụ đột xuất do Hiệu trưởng phân công', 'Gồm: hồ sơ thi, hoạt động tập thể, trực tăng cường… 01 lần', 'lần', 10, 2, 1)
    ]
  },
  {
    key: 'cap_duong',
    name: 'Cấp dưỡng',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: true,
    items: [
      I('Nghiệp vụ chính', 'Phục vụ bữa ăn tập thể', 'Hoàn thành 01 bữa ăn (sáng, trưa, tối) cho toàn bộ học sinh nội trú / 01 bữa ăn đảm bảo đúng giờ, đủ định lượng, an toàn, chất lượng', 'bữa', 630, 3, 1, 'Đơn vị chuẩn. 210 ngày học/năm × 3 bữa/ngày.'),
      I('Nghiệp vụ chính', 'Chế biến suất đặc biệt/tươi (lễ, Tết, ngày hội)', 'Chuẩn bị và phục vụ 01 bữa ăn đặc biệt (cải thiện) cho dịp lễ, Tết, tổng kết, thi đấu', 'bữa', 10, 3, 1.5, 'Khối lượng và yêu cầu cao hơn bữa thường.'),
      I('Công tác chuẩn bị & hậu cần bếp', 'Nhập, bảo quản thực phẩm', 'Xử lý 01 đợt giao nhận thực phẩm (kiểm đếm, chất lượng, sắp xếp kho, bảo quản đúng quy định)', 'đợt', 210, 2, 0.5, 'Mỗi ngày một đợt.'),
      I('Công tác chuẩn bị & hậu cần bếp', 'Sơ chế thực phẩm', 'Hoàn thành khâu sơ chế thực phẩm cho 01 bữa ăn (nhặt, rửa, cắt, thái, làm sạch)', 'bữa', 630, 2, 0.3),
      I('Công tác chuẩn bị & hậu cần bếp', 'Hoàn thiện hồ sơ kiểm thực 3 bước', 'Ghi chép, lưu trữ đầy đủ, chính xác sổ sách kiểm thực (tiếp nhận, chế biến, trước khi ăn)', 'bộ hồ sơ/bữa', 630, 2, 0.1, 'Theo Nghị định 15/2018/NĐ-CP.'),
      I('Công tác chuẩn bị & hậu cần bếp', 'Thực hiện lưu mẫu thức ăn', 'Lấy và bảo quản mẫu thức ăn 100g/món, trong 24h theo đúng quy trình', 'lần', 630, 2, 0.1, 'Theo Thông tư 30/2012/TT-BYT.'),
      I('Công tác chuẩn bị & hậu cần bếp', 'Thu dọn, vệ sinh nhà bếp sau bữa ăn', 'Làm sạch khu vực sơ chế, chế biến, dụng cụ nấu nướng, sắp xếp gọn gàng', 'bữa', 630, 2, 0.2),
      I('Công tác chuẩn bị & hậu cần bếp', 'Vệ sinh nhà ăn (bàn ghế, nền, khu rửa bát)', 'Hướng dẫn học sinh trực ban lau dọn bàn ghế, quét nền, lau sàn sau ăn', 'ngày', 210, 2, 0.5),
      I('Công tác chuẩn bị & hậu cần bếp', 'Thu gom, xử lý rác thải, chất thải nhà bếp', 'Thu gom rác hữu cơ, vô cơ, đổ đúng nơi quy định, vệ sinh khu vực chứa rác', 'ngày', 210, 2, 0.3),
      I('Công tác chuẩn bị & hậu cần bếp', 'Hướng dẫn học sinh đánh rửa dụng cụ ăn uống (bát, đũa, thìa, khay)', 'Vệ sinh, khử trùng toàn bộ dụng cụ ăn uống đảm bảo tiêu chuẩn vệ sinh', 'bữa', 630, 2, 0.2),
      I('Công tác chuẩn bị & hậu cần bếp', 'Vệ sinh định kỳ thiết bị bếp (tủ đông, tủ mát, bếp, hút mùi)', 'Lau chùi, vệ sinh chuyên sâu thiết bị bếp theo định kỳ', 'tháng/lần', 12, 3, 2),
      I('Công tác chuẩn bị & hậu cần bếp', 'Tổng vệ sinh nhà bếp, nhà ăn', 'Vệ sinh tổng thể, lau kính, khung cửa, rãnh thoát nước, quét mạng nhện, sắp xếp kho', 'đợt', 4, 3, 5, 'Theo văn bản chỉ đạo của trường.'),
      I('Công tác quản lý, xây dựng hồ sơ', 'Xây dựng thực đơn, định lượng hàng ngày/tuần', 'Lập thực đơn chi tiết, tính toán định lượng, giá thành cho từng bữa', 'bản/tháng', 12, 3, 2),
      I('Công tác quản lý, xây dựng hồ sơ', 'Kiểm kê, đánh giá tình trạng thiết bị bếp', 'Rà soát, thống kê, báo cáo tình trạng thiết bị, đề xuất sửa chữa, thanh lý', 'báo cáo/năm', 2, 4, 6, 'Theo báo cáo của Tổ Quản trị - Đời sống (2026).'),
      I('Công tác quản lý, xây dựng hồ sơ', 'Hoàn thiện hồ sơ, hợp đồng cung cấp thực phẩm', 'Lưu trữ, cập nhật hợp đồng, hóa đơn, chứng từ của nhà cung cấp', 'bộ hồ sơ/năm', 2, 3, 3),
      I('Công tác quản lý, xây dựng hồ sơ', 'Lập sổ sách theo dõi (nhập - xuất - tồn, kiểm thực, lưu mẫu)', 'Cập nhật đầy đủ, chính xác các loại sổ sách theo quy định', 'bộ hồ sơ/tháng', 12, 2, 2),
      I('Công tác quản lý, xây dựng hồ sơ', 'Niêm yết công khai thực đơn, định lượng, giá thành', 'Cập nhật và công bố thông tin bữa ăn tại bảng tin nhà ăn', 'tháng', 12, 1, 0.5, 'Theo Thông tư 09/2024/TT-BGDĐT và văn bản chỉ đạo của trường.'),
      I('Nhiệm vụ khác theo phân công của nhà trường', 'Tham gia dọn dẹp, di chuyển thiết bị cũ', 'Hỗ trợ di dời tủ, bàn ghế, thiết bị bếp cũ theo yêu cầu', 'lần', 4, 2, 1, 'Theo văn bản chỉ đạo của trường.'),
      I('Nhiệm vụ khác theo phân công của nhà trường', 'Trực bếp (ngày lễ, Tết, cuối tuần khi có học sinh)', 'Đảm bảo vận hành bếp, phục vụ ăn uống cho học sinh ở lại', 'ca', 10, 2, 1.5),
      I('Nhiệm vụ khác theo phân công của nhà trường', 'Tham gia tập huấn an toàn thực phẩm', 'Hoàn thành khóa tập huấn, cập nhật kiến thức, cấp giấy xác nhận', 'khóa/năm', 1, 2, 2, 'Theo Thông tư 15/2012/TT-BYT.')
    ]
  },
  {
    key: 'giao_vu',
    name: 'Giáo vụ',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: [
      I('Quản lý hồ sơ, sổ sách học sinh', 'Quản lý hồ sơ học sinh', 'Quản lý, theo dõi hồ sơ HS (học bạ, giấy khai sinh, sổ đăng bộ, hồ sơ chuyển trường). Sản phẩm: 01 lượt hồ sơ HS được cập nhật, sắp xếp, lưu trữ, bảo quản', 'HS/năm', 500, 2, 0.1),
      I('Quản lý hồ sơ, sổ sách học sinh', 'Cập nhật sổ đầu bài', 'Theo dõi, kiểm tra, đôn đốc ghi chép sổ đầu bài các lớp. Sản phẩm: 01 tuần các lớp được kiểm tra, có báo cáo', 'tuần', 35, 2, 0.5),
      I('Quản lý hồ sơ, sổ sách học sinh', 'Quản lý SMAS, cơ sở dữ liệu ngành', 'Nhập, cập nhật thông tin HS (điểm, chuyên cần, học bạ số, dữ liệu EMIS). Sản phẩm: 01 tháng dữ liệu được cập nhật đầy đủ, chính xác', 'tháng', 12, 3, 1.5),
      I('Quản lý hồ sơ, sổ sách học sinh', 'Tổng hợp kết quả học tập, rèn luyện', 'Tổng hợp điểm, xếp loại học lực, hạnh kiểm, in ấn, báo cáo. Sản phẩm: 01 đợt (giữa kỳ, cuối kỳ)', 'đợt', 4, 3, 3),
      I('Quản lý hồ sơ, sổ sách học sinh', 'Quản lý học bạ', 'Quản lý học bạ gốc, cập nhật, bảo quản, cấp phát khi HS chuyển trường, tốt nghiệp. Sản phẩm: 01 năm học bạ được quản lý', 'năm', 1, 3, 5),
      I('Tổ chức đào tạo, thi cử', 'Lập thời khóa biểu', 'Lập TKB cho toàn trường (nếu Hiệu trưởng giao). Sản phẩm: TKB', 'học kỳ', 18, 4, 8),
      I('Tổ chức đào tạo, thi cử', 'Xây dựng kế hoạch kiểm tra, thi', 'Lập lịch kiểm tra giữa kỳ, cuối kỳ HK, thi HSG, thi thử Tuyển sinh, TN THPT. Sản phẩm: 01 kế hoạch', 'năm', 1, 3, 4),
      I('Tổ chức đào tạo, thi cử', 'Lập danh sách phòng kiểm tra/thi, coi kiểm tra/thi', 'Lập DS phòng thi, phân công cán bộ coi thi cho 01 đợt thi. Sản phẩm: 01 đợt thi (giữa kỳ, cuối kỳ, HSG, thi thử)', 'đợt', 5, 3, 3),
      I('Tổ chức đào tạo, thi cử', 'In sao đề thi, quản lý bài kiểm tra/thi', 'Tổ chức in sao, bảo quản, phân phối đề kiểm tra/thi; quản lý bài kiểm tra/thi. Sản phẩm: 01 đợt thi', 'đợt', 5, 3, 4),
      I('Tổ chức đào tạo, thi cử', 'Tổng hợp kết quả kiểm tra/thi', 'Nhập điểm, xử lý điểm kiểm tra/thi, in bảng điểm, thông báo KQ. Sản phẩm: 01 đợt thi', 'đợt', 5, 3, 3),
      I('Tuyển sinh, chuyển trường', 'Tham gia công tác tuyển sinh đầu cấp', 'Tiếp nhận hồ sơ, tổ chức thi/xét tuyển, thông báo kết quả. Sản phẩm: 01 đợt tuyển sinh', 'năm', 1, 4, 10),
      I('Tuyển sinh, chuyển trường', 'Tiếp nhận hồ sơ chuyển trường', 'Tiếp nhận, kiểm tra, xác nhận hồ sơ HS chuyển đến/chuyển đi. Sản phẩm: 01 HS', 'HS', 50, 2, 0.2),
      I('Nhiệm vụ thư ký hội đồng', 'Lập chương trình, nội dung họp Hội đồng trường, HĐSP', 'Soạn thảo chương trình, chuẩn bị tài liệu cho 01 cuộc họp. Sản phẩm: 01 cuộc họp', 'cuộc', 8, 3, 2),
      I('Nhiệm vụ thư ký hội đồng', 'Ghi biên bản họp, lưu trữ hồ sơ Hội đồng', 'Ghi chép biên bản, lưu trữ hồ sơ, văn bản của Hội đồng. Sản phẩm: 01 cuộc họp', 'cuộc', 8, 2, 1.5),
      I('Nhiệm vụ thư ký hội đồng', 'Tổng hợp báo cáo, thông báo kết luận', 'Tổng hợp kết quả, soạn thảo thông báo, nghị quyết của Hội đồng. Sản phẩm: 01 văn bản', 'văn bản', 8, 3, 2),
      I('Nhiệm vụ hành chính, phối hợp', 'Phối hợp quản lý học sinh hàng ngày', 'Phối hợp GVCN, GV trực quản lý nề nếp, chuyên cần HS. Sản phẩm: 01 ngày', 'ngày', 210, 2, 0.2),
      I('Nhiệm vụ hành chính, phối hợp', 'Lập báo cáo định kỳ (tháng, học kỳ, năm)', '01 báo cáo', 'báo cáo', 6, 3, 2),
      I('Nhiệm vụ hành chính, phối hợp', 'Quản lý hồ sơ cán bộ, giáo viên (phần hành chính)', 'Lưu trữ hồ sơ CBGV; theo dõi chuyên cần, nghỉ dạy. Sản phẩm: 01 năm hồ sơ được quản lý', 'năm', 1, 3, 4),
      I('Nhiệm vụ khác theo phân công', 'Hỗ trợ tổ chức sự kiện, hoạt động tập thể', 'Tham gia chuẩn bị, phục vụ Hội nghị VC-NLĐ, Đoàn, Đội, hoạt động ngoại khóa. Sản phẩm: 01 sự kiện', 'sự kiện', 6, 2, 1),
      I('Nhiệm vụ khác theo phân công', 'Nhiệm vụ đột xuất do Hiệu trưởng phân công', 'Xử lý công việc phát sinh (hồ sơ thi tốt nghiệp, thanh tra, kiểm tra, phúc khảo). Sản phẩm: 01 lần', 'lần', 15, 2, 0.5),
      I('Nhiệm vụ khác theo phân công', 'Tham gia tập huấn, bồi dưỡng chuyên môn', 'Hoàn thành lớp tập huấn (nghiệp vụ giáo vụ, CNTT, SMAS…). Sản phẩm: 01 lớp', 'lớp', 2, 2, 2),
      I('Nhiệm vụ khác theo phân công', 'Hoàn thiện hồ sơ kiêm nhiệm (nếu có)', 'Hoàn thành hồ sơ của tổ chức được phân công kiêm nhiệm', 'bộ hồ sơ', 1, 2, 3)
    ]
  },
  {
    key: 'bao_ve',
    name: 'Bảo vệ',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: true,
    items: [
      I('Nghiệp vụ chính (ca trực)', 'Trực ca hàng ngày', 'Hoàn thành 01 ca trực (theo phân công ca 1, 2, 3)', 'ca', 365, 2, 1, 'Đơn vị chuẩn cho bảo vệ. 3 ca/ngày, 365 ngày/năm.'),
      I('Nghiệp vụ chính (ca trực)', 'Tuần tra, kiểm tra an ninh', 'Biên bản tuần tra (hoặc báo cáo trực), phát hiện xử lý kịp thời. 01 lần tuần tra toàn bộ khuôn viên trường (khu học tập, KTX, nhà ăn, hàng rào)', 'lần', 730, 2, 0.5, 'Mỗi ca trực ít nhất 2 lần tuần tra (theo thông lệ).'),
      I('Kiểm soát ra vào, an ninh', 'Kiểm soát học sinh ra vào', '01 lượt học sinh ra ngoài được kiểm soát đúng quy định (thẻ, giấy phép)', 'lượt', 12000, 1, 0.02, 'Theo Quy định ra ngoài: mỗi HS/lần đều kiểm tra thẻ, giấy, ghi sổ. (30% HS × 2 lần/tuần × 35 tuần)'),
      I('Kiểm soát ra vào, an ninh', 'Kiểm soát khách đến liên hệ, phụ huynh', '01 lượt khách đến được kiểm soát (CCCD, ghi sổ, hướng dẫn)', 'lượt', 1000, 1, 0.05, 'Theo Quy định thăm nuôi, an ninh.'),
      I('Kiểm soát ra vào, an ninh', 'Kiểm tra đồ mang vào/ra khỏi trường', '01 lượt kiểm tra đồ đạc (nghi vấn, hoặc theo yêu cầu đột xuất)', 'lượt', 200, 2, 0.2, 'Đặc biệt kiểm tra đồ ăn, chất cấm vào KTX (theo Nội quy).'),
      I('Quản lý tài sản, phòng cháy chữa cháy', 'Kiểm tra, bảo quản hệ thống PCCC', '01 lần kiểm tra bình chữa cháy, họng nước, lối thoát hiểm (định kỳ)', 'báo cáo', 12, 2, 1, 'Mỗi tháng kiểm tra 1 lần.'),
      I('Quản lý tài sản, phòng cháy chữa cháy', 'Giám sát, phát hiện xử lý sự cố PCCC', '01 sự cố (cháy, chập điện, rò rỉ gas) được xử lý kịp thời, báo cáo', 'lần', 2, 4, 5, 'Tình huống hiếm, nhưng ảnh hưởng lớn.'),
      I('Quản lý tài sản, phòng cháy chữa cháy', 'Quản lý chìa khóa các phòng, cổng', '01 tháng quản lý, cấp phát, thu hồi chìa khóa an toàn, đúng quy định', 'tháng', 12, 1, 0.5, 'Theo Quy chế làm việc.'),
      I('Quản lý tài sản, phòng cháy chữa cháy', 'Đánh trống báo hiệu các buổi học, sinh hoạt', '01 ngày thực hiện đánh trống đúng giờ, đúng hiệu lệnh', 'ngày', 210, 1, 0.2, 'Theo Thời gian biểu (7h15; 11h45; 13h45; 19h15; 22h15…).'),
      I('Xử lý vi phạm, sự cố', 'Xử lý vi phạm nội quy của học sinh (trong giờ trực)', '01 vụ việc (đánh nhau, trèo tường, mất trật tự, sử dụng điện thoại trái phép…) được phát hiện, xử lý, báo cáo', 'lần', 50, 3, 1, 'Theo Quy chế thi đua.'),
      I('Xử lý vi phạm, sự cố', 'Xử lý sự cố đột xuất (hỏng hóc, mất điện, cháy nổ nhỏ)', '01 sự cố được khắc phục tạm thời hoặc báo cáo kịp thời', 'lần', 20, 2, 1),
      I('Xử lý vi phạm, sự cố', 'Hỗ trợ y tế, cấp cứu học sinh (gọi xe, mở cửa, đón xe)', '01 lần hỗ trợ (ban đêm, ngày lễ)', 'lần', 20, 2, 0.5, 'Theo Nội quy, trách nhiệm đảm bảo an toàn.'),
      I('Nhiệm vụ khác', 'Nhiệm vụ đột xuất do Hiệu trưởng phân công', 'Gồm: tham gia di dời thiết bị, phục vụ hội thao, thi cử. 01 lần', 'lần', 10, 2, 1)
    ]
  },
  {
    key: 'lai_xe',
    name: 'Lái xe',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: [
      I('Nghiệp vụ cốt lõi', 'Chạy xe theo lịch hoặc đột xuất', 'Hoàn thành 01 chuyến xe: đưa đón học sinh đi thi, đi thực tế, giáo viên công tác, cấp cứu học sinh', 'chuyến', 150, 3, 1, 'Đơn vị chuẩn.'),
      I('Công tác bảo dưỡng, an toàn', 'Vệ sinh, bảo dưỡng xe định kỳ', '01 lần vệ sinh, kiểm tra dầu mỡ, lốp, phanh (tuần)', 'lần', 52, 2, 0.5),
      I('Công tác bảo dưỡng, an toàn', 'Đưa xe đi bảo dưỡng, sửa chữa định kỳ', '01 lần đưa xe đi bảo dưỡng/sửa chữa tại gara theo lịch hoặc phát sinh', 'lần', 4, 2, 2),
      I('Công tác bảo dưỡng, an toàn', 'Kiểm tra an toàn trước và sau mỗi chuyến', '01 lần kiểm tra (đèn, phanh, còi, nhiên liệu) và ghi nhật ký', 'lần', 300, 1, 0.1),
      I('Quản lý hồ sơ', 'Ghi chép nhật ký xe, lưu lịch trình', '01 tháng cập nhật', 'tháng', 12, 1, 0.5),
      I('Quản lý hồ sơ', 'Nhiệm vụ đột xuất (chở đồ, đưa đón đột xuất ngoài lịch)', '01 chuyến phát sinh', 'chuyến', 30, 2, 1)
    ]
  },
  {
    key: 'quan_sinh',
    name: 'Quản sinh',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: [
      I('Quản lý, giám sát học sinh', 'Trực ca đêm', '01 ca đêm hoàn thành nhiệm vụ quản lý học sinh tại KTX (theo Thời gian biểu)', 'ca', 256, 3, 1, 'Đơn vị chuẩn cho quản sinh. 256 đêm/năm học.'),
      I('Quản lý, giám sát học sinh', 'Điểm danh sĩ số học sinh trước khi đi ngủ (22h15)', '01 lần điểm danh, báo cáo, xử lý học sinh vắng mặt', 'lần', 256, 2, 0.5, 'Theo Thời gian biểu.'),
      I('Quản lý, giám sát học sinh', 'Kiểm tra nội vụ sau 22h30', '01 đêm kiểm tra vệ sinh, sắp xếp đồ đạc, giờ giấc sinh hoạt', 'đêm', 256, 2, 0.5, 'Theo Quy chế thi đua (nội vụ, mức trừ điểm).'),
      I('Quản lý, giám sát học sinh', 'Kiểm tra, quản lý việc sử dụng điện thoại sau 22h đêm', '01 đêm nhắc nhở, ghi nhận vi phạm (nếu có)', 'đêm', 256, 2, 0.3, 'Theo Nội quy KTX'),
      I('Quản lý, giám sát học sinh', 'Phát hiện, xử lý, báo cáo vi phạm nội quy KTX', 'Gồm: đánh nhau, gây mất trật tự, uống rượu, hút thuốc, ra ngoài trái phép. 01 vụ việc được xử lý, lập biên bản, báo cáo', 'lần', 30, 4, 2, 'Theo Nội quy KTX và Quy chế thi đua.'),
      I('Quản lý, giám sát học sinh', 'Xử lý học sinh ốm đau đột xuất', 'Gồm: đưa đi phòng y tế, gọi cấp cứu, liên hệ GVCN. 01 lần xử lý, báo cáo', 'lần', 30, 3, 1.5),
      I('Phòng cháy, an toàn', 'Kiểm tra an toàn PCCC, điện, nước tại KTX', '01 đêm kiểm tra, phát hiện, xử lý/báo cáo', 'đêm', 256, 2, 0.3),
      I('Phòng cháy, an toàn', 'Tham gia diễn tập PCCC (nếu có)', '01 buổi tham gia', 'buổi', 1, 2, 2),
      I('Hỗ trợ học sinh, nhiệm vụ khác', 'Hỗ trợ học sinh về sinh hoạt (điện, nước, khóa cửa)', '01 lần xử lý (đêm)', 'lần', 100, 1, 0.2),
      I('Hỗ trợ học sinh, nhiệm vụ khác', 'Bàn giao ca với bảo vệ/trực ban sáng', '01 lần bàn giao tình hình, vi phạm, công việc tồn đọng', 'lần', 256, 1, 0.1),
      I('Hỗ trợ học sinh, nhiệm vụ khác', 'Nhiệm vụ đột xuất do Hiệu trưởng/BGH phân công', '01 lần', 'lần', 5, 2, 1)
    ]
  },
  {
    key: 'cong_nghe_thong_tin',
    name: 'Công nghệ thông tin',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: []
  },
  {
    key: 'co_so_vat_chat',
    name: 'Cơ sở vật chất',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: []
  },
  {
    key: 've_sinh',
    name: 'Vệ sinh',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: []
  },
  {
    key: 'thu_quy',
    name: 'Thủ quỹ',
    formula: 'STAFF',
    quotaGroup: 'Nhân viên',
    teamQuantities: false,
    items: []
  }
]
